-- MP-03 · Checkout con Mercado Pago (docs/SPEC.md B-18 a B-21).
--
--  1. Alta idempotente: lotus_start_subscription acepta el id de la suscripción (el servidor lo genera
--     ANTES de llamar a Mercado Pago para armar la `external_reference`), las retenciones reales del
--     primer cobro y un modo «pendiente» para cuando la pasarela autorizó la suscripción pero el
--     primer pago todavía no se pudo confirmar (queda `pendiente`, sin cobro aprobado).
--  2. Cancelación efectiva: `cancel_requested_at` registra que se pidió cancelar y la pasarela no lo
--     confirmó; mientras tanto la suscripción sigue viva y se reintenta. Nunca se marca `cancelada`
--     sin confirmación del proveedor.

alter table public.subscriptions add column cancel_requested_at timestamptz;

-- Se reemplaza la firma de 11 parámetros (no se dejan dos sobrecargas ambiguas). Los parámetros
-- nuevos van al final y tienen valor por defecto: las llamadas anteriores siguen funcionando.
drop function public.lotus_start_subscription(uuid, text, text, text, text, text, text, timestamptz, bigint, timestamptz, text);

create function public.lotus_start_subscription(
  p_link_id uuid,
  p_payer_name text,
  p_payer_email text,
  p_payer_phone text,
  p_provider text,
  p_provider_ref text,
  p_manage_token_hash text,
  p_terms_accepted_at timestamptz,
  p_fee_cop bigint,
  p_next_charge_at timestamptz,
  p_charge_ref text,
  p_subscription_id uuid default null,
  p_withholding_cop bigint default 0,
  p_pending boolean default false
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.payment_links;
  v_sub_id uuid := coalesce(p_subscription_id, gen_random_uuid());
begin
  select * into v_link from public.payment_links where id = p_link_id for share;
  if not found or v_link.status <> 'activo' then raise exception 'link_unavailable'; end if;

  insert into public.subscriptions
    (id, link_id, user_id, payer_name, payer_email, payer_phone, status, amount_cop, frequency, installments,
     provider, provider_ref, manage_token_hash, terms_accepted_at, next_charge_at)
  values
    (v_sub_id, v_link.id, v_link.user_id, btrim(p_payer_name), lower(btrim(p_payer_email)), p_payer_phone,
     case when p_pending then 'pendiente' else 'activa' end,
     v_link.amount_cop, v_link.frequency, v_link.installments,
     p_provider, p_provider_ref, p_manage_token_hash, p_terms_accepted_at,
     case when p_pending then null else p_next_charge_at end);

  -- Pendiente: sin cobro aprobado; la cuota 1 se registra cuando la pasarela la confirme.
  if not p_pending then
    perform public.lotus_apply_charge(v_sub_id, 1, now(), p_fee_cop, 'aprobada', p_charge_ref, p_next_charge_at,
                                      coalesce(p_withholding_cop, 0));
  end if;
  return v_sub_id;
end;
$$;

-- Registra que se pidió cancelar. Solo aplica a suscripciones vivas; no cambia su estado. Devuelve
-- true si la solicitud quedó (o ya estaba) registrada sobre una suscripción viva.
create function public.lotus_request_cancel(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  update public.subscriptions
     set cancel_requested_at = coalesce(cancel_requested_at, now())
   where id = p_subscription_id and status in ('activa', 'pendiente');
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.lotus_start_subscription(uuid, text, text, text, text, text, text, timestamptz, bigint, timestamptz, text, uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.lotus_start_subscription(uuid, text, text, text, text, text, text, timestamptz, bigint, timestamptz, text, uuid, bigint, boolean) to service_role;
revoke all on function public.lotus_request_cancel(uuid) from public, anon, authenticated;
grant execute on function public.lotus_request_cancel(uuid) to service_role;
