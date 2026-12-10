-- MP-04 · Webhooks y conciliación (docs/SPEC.md B-06, B-22, B-24).
--
--  1. `payment_events`: cada aviso de la pasarela se guarda crudo, con clave única por aviso. Un aviso
--     repetido no crea otra fila; los que fallan quedan en `error` con su motivo para reintentarlos.
--  2. `lotus_record_provider_charge`: aplica un cobro de la pasarela. Calcula el número de cuota DENTRO
--     del bloqueo de la suscripción (dos avisos en paralelo no se pisan) y delega en lotus_apply_charge
--     (idempotente por proveedor + referencia). Un «fallido» tardío nunca revierte un «aprobado».
--  3. `lotus_sync_subscription_state`: refleja el estado de la suscripción en la pasarela
--     (autorizada, pausada, cancelada, terminada) sin resucitar suscripciones terminales.
--
-- Todo es solo para el servidor (service role); el cliente no lee ni escribe estas tablas.

alter table public.subscriptions add column paused_at timestamptz;

-- ---------- payment_events ----------
create table public.payment_events (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null,
  -- Identifica el aviso: tema + acción + recurso + id de notificación (los reenvíos repiten la misma clave).
  event_key       text not null,
  topic           text not null,
  action          text,
  resource_id     text not null,
  request_id      text,
  payload         jsonb not null,          -- cuerpo crudo del aviso (solo ids; sin datos personales)
  status          text not null default 'recibido',
  reason          text,                    -- motivo del rechazo o del error (sin datos personales)
  attempts        integer not null default 0,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  external_reference text,
  locked_at       timestamptz,
  received_at     timestamptz not null default now(),
  processed_at    timestamptz,
  constraint payment_events_status check (status in ('recibido', 'procesando', 'procesado', 'rechazado', 'error')),
  constraint payment_events_key unique (provider, event_key)
);
create index payment_events_pending_idx on public.payment_events (status, received_at)
  where status in ('recibido', 'procesando', 'error');
create index payment_events_ref_idx on public.payment_events (external_reference) where external_reference is not null;

alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;

-- Guarda un aviso; si la clave ya existe devuelve el existente (is_new = false). Atómico.
create function public.lotus_receive_payment_event(
  p_provider text, p_event_key text, p_topic text, p_action text,
  p_resource_id text, p_request_id text, p_payload jsonb
) returns table (id uuid, is_new boolean, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.payment_events (provider, event_key, topic, action, resource_id, request_id, payload)
  values (p_provider, p_event_key, p_topic, p_action, p_resource_id, p_request_id, p_payload)
  on conflict (provider, event_key) do nothing
  returning public.payment_events.id into v_id;

  if v_id is not null then
    return query select v_id, true, 'recibido'::text;
  else
    return query select e.id, false, e.status from public.payment_events e
      where e.provider = p_provider and e.event_key = p_event_key;
  end if;
end;
$$;

-- Toma el aviso para procesarlo: solo uno gana (recibido/error, o «procesando» con el bloqueo vencido).
create function public.lotus_claim_payment_event(p_id uuid, p_stale_seconds integer default 300)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  update public.payment_events
     set status = 'procesando', locked_at = now(), attempts = attempts + 1
   where id = p_id
     and (status in ('recibido', 'error')
          or (status = 'procesando' and locked_at < now() - make_interval(secs => p_stale_seconds)));
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- ---------- Cobro de la pasarela ----------
-- Aplica un cobro ya verificado contra la pasarela. Devuelve la cuota y si esta llamada la creó.
create function public.lotus_record_provider_charge(
  p_subscription_id uuid,
  p_provider_ref text,
  p_status text,
  p_fee_cop bigint,
  p_withholding_cop bigint,
  p_paid_at timestamptz,
  p_next_charge_at timestamptz
) returns table (out_charge_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.subscriptions;
  v_existing uuid;
  v_id uuid;
begin
  if p_provider_ref is null or btrim(p_provider_ref) = '' then raise exception 'provider_ref_required'; end if;
  if p_status not in ('aprobada', 'fallida') then raise exception 'invalid_charge_status'; end if;

  -- Bloqueo de la suscripción: serializa los avisos concurrentes de una misma suscripción.
  select * into v_sub from public.subscriptions where id = p_subscription_id for update;
  if not found then raise exception 'subscription_not_found'; end if;

  -- Ya registrado (aviso repetido o fuera de orden): no se cambia. Un «fallido» tardío no revierte un «aprobado».
  select id into v_existing from public.charges where provider = v_sub.provider and provider_ref = p_provider_ref;
  if found then return query select v_existing, false; return; end if;

  v_id := public.lotus_apply_charge(
    p_subscription_id, v_sub.charges_paid + 1, coalesce(p_paid_at, now()), p_fee_cop, p_status,
    p_provider_ref, p_next_charge_at, coalesce(p_withholding_cop, 0));

  -- El cobro ocurrió cuando la pasarela lo aprobó, no cuando Lotus se enteró (avisos tardíos, conciliación).
  if p_status = 'aprobada' and p_paid_at is not null then
    update public.charges set paid_at = p_paid_at where id = v_id;
    update public.transactions set occurred_at = p_paid_at where charge_id = v_id;
  end if;

  return query select v_id, true;
end;
$$;

-- ---------- Estado de la suscripción ----------
-- p_state: estado en la pasarela (authorized, paused, cancelled, finished). Solo mueve suscripciones vivas
-- (pendiente/activa); una cancelada o completada no resucita. Devuelve true si algo cambió.
create function public.lotus_sync_subscription_state(
  p_subscription_id uuid,
  p_state text,
  p_next_charge_at timestamptz default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.subscriptions;
begin
  if p_state not in ('authorized', 'paused', 'cancelled', 'finished') then raise exception 'invalid_state'; end if;
  select * into v_sub from public.subscriptions where id = p_subscription_id for update;
  if not found then raise exception 'subscription_not_found'; end if;
  if v_sub.status not in ('pendiente', 'activa') then return false; end if;

  if p_state = 'authorized' then
    update public.subscriptions
       set status = 'activa', paused_at = null,
           next_charge_at = coalesce(p_next_charge_at, next_charge_at)
     where id = p_subscription_id and (status <> 'activa' or paused_at is not null);
    return found;
  elsif p_state = 'paused' then
    if v_sub.paused_at is not null then return false; end if;
    update public.subscriptions set paused_at = now() where id = p_subscription_id;
    return true;
  elsif p_state = 'cancelled' then
    return public.lotus_cancel_subscription(p_subscription_id);
  else
    -- Terminada: solo se completa si ya se registraron todas las cuotas (un aviso de fin puede llegar
    -- antes que el de la última cuota, que todavía necesita la suscripción viva).
    if v_sub.installments is not null and v_sub.charges_paid >= v_sub.installments then
      update public.subscriptions set status = 'completada', next_charge_at = null where id = p_subscription_id;
      return true;
    end if;
    return false;
  end if;
end;
$$;

revoke all on function public.lotus_receive_payment_event(text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.lotus_claim_payment_event(uuid, integer) from public, anon, authenticated;
revoke all on function public.lotus_record_provider_charge(uuid, text, text, bigint, bigint, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.lotus_sync_subscription_state(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.lotus_receive_payment_event(text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.lotus_claim_payment_event(uuid, integer) to service_role;
grant execute on function public.lotus_record_provider_charge(uuid, text, text, bigint, bigint, timestamptz, timestamptz) to service_role;
grant execute on function public.lotus_sync_subscription_state(uuid, text, timestamptz) to service_role;
