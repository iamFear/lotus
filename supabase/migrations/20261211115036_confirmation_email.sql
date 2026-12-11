-- MP-05b · Correo de confirmación de la primera cuota (docs/SPEC.md B-26).
--
--  * `subscriptions.confirmation_sent_at`: el correo ya salió (un solo correo por suscripción).
--  * `subscriptions.confirmation_claimed_at`: reclamo en curso (vence a los 10 minutos si el proceso murió).
--  * `subscriptions.confirmation_attempts`: envíos fallidos; con 5 deja de reintentarse.
--  * `lotus_claim_confirmation_email`: UNA sentencia atómica; solo un proceso gana el envío. Devuelve los
--    datos del correo (sin comisiones, sin retenciones, sin datos de tarjeta).
--  * `lotus_finish_confirmation_email`: marca enviado, o libera el reclamo y cuenta el intento fallido.
--
-- Solo para el servidor (service role). El cliente no ejecuta estas funciones.

do $$
begin
  -- Solo la primera vez: las suscripciones anteriores a esta migración no deben recibir un correo de
  -- «bienvenida» tardío. Si la migración se vuelve a ejecutar, no se toca nada.
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'subscriptions' and column_name = 'confirmation_sent_at'
  ) then
    alter table public.subscriptions
      add column confirmation_sent_at timestamptz,
      add column confirmation_claimed_at timestamptz,
      add column confirmation_attempts integer not null default 0;
    update public.subscriptions set confirmation_sent_at = now();
  end if;
end;
$$;

-- Barrido de la conciliación: pendientes de correo.
create index if not exists subscriptions_confirmation_pending_idx
  on public.subscriptions (created_at)
  where confirmation_sent_at is null;

create or replace function public.lotus_claim_confirmation_email(p_subscription uuid)
returns table (
  out_payer_name text,
  out_payer_email text,
  out_amount_cop bigint,
  out_frequency text,
  out_installments integer,
  out_next_charge_at timestamptz,
  out_link_title text,
  out_merchant_name text,
  out_paid_at timestamptz,
  out_sandbox boolean,
  out_provider text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with claimed as (
    update public.subscriptions s
       set confirmation_claimed_at = now(),
           -- Tomar un reclamo vencido (el proceso anterior murió sin terminar) cuenta como intento fallido.
           confirmation_attempts = s.confirmation_attempts + (case when s.confirmation_claimed_at is not null then 1 else 0 end)
     where s.id = p_subscription
       and s.confirmation_sent_at is null
       and s.confirmation_attempts < 5
       and (s.confirmation_claimed_at is null or s.confirmation_claimed_at < now() - interval '10 minutes')
       and s.status <> 'cancelada'
       and exists (select 1 from public.charges c where c.subscription_id = s.id and c.status = 'aprobada')
    returning s.id, s.link_id, s.user_id, s.payer_name, s.payer_email, s.amount_cop, s.frequency,
              s.installments, s.next_charge_at, s.provider
  )
  select cl.payer_name, cl.payer_email, cl.amount_cop, cl.frequency, cl.installments, cl.next_charge_at,
         l.title,
         coalesce(nullif(btrim(p.business_name), ''), btrim(p.first_name || ' ' || p.last_name)),
         fc.paid_at, fc.sandbox, cl.provider
    from claimed cl
    join public.payment_links l on l.id = cl.link_id
    join public.profiles p on p.id = cl.user_id
    cross join lateral (
      select c.paid_at, c.sandbox
        from public.charges c
       where c.subscription_id = cl.id and c.status = 'aprobada'
       order by c.installment_no, c.attempt
       limit 1
    ) fc;
end;
$$;

-- p_ok = true  → marca el correo como enviado.
-- p_ok = false → libera el reclamo; p_count_attempt = false evita gastar un intento (p. ej. si al final no había destino).
create or replace function public.lotus_finish_confirmation_email(
  p_subscription uuid,
  p_ok boolean,
  p_count_attempt boolean default true
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if p_ok then
    update public.subscriptions
       set confirmation_sent_at = now(), confirmation_claimed_at = null
     where id = p_subscription and confirmation_sent_at is null;
  else
    update public.subscriptions
       set confirmation_claimed_at = null,
           confirmation_attempts = confirmation_attempts + (case when p_count_attempt then 1 else 0 end)
     where id = p_subscription and confirmation_sent_at is null;
  end if;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.lotus_claim_confirmation_email(uuid) from public, anon, authenticated;
revoke all on function public.lotus_finish_confirmation_email(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.lotus_claim_confirmation_email(uuid) to service_role;
grant execute on function public.lotus_finish_confirmation_email(uuid, boolean, boolean) to service_role;
