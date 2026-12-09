-- B2 · Saldo del comercio y liquidaciones (docs/SPEC.md B-16 y B-17).
--
-- Modelo de fondos (MP-00): una sola cuenta de Mercado Pago, la de Lotus, recauda todos los cobros.
-- Lotus lleva el saldo de cada comercio y el administrador lo liquida (en la beta, a mano y simulado).
--
--   saldo = Σ (amount − fee − withholding) de los cobros APROBADOS − Σ liquidaciones registradas
--
-- Los cobros reembolsados no suman. «Disponible» = neto de los cobros cuyo plazo de retiro ya pasó
-- (paid_at + días del plan) menos lo liquidado; «en camino» = neto de los que aún no.
--
-- Privilegios, como en las migraciones anteriores:
--  * Los datos bancarios (documento y número de cuenta) NO se pueden leer con el rol `authenticated`:
--    solo se le concede select de las columnas no sensibles (+ los últimos 4 dígitos). Escribe el
--    servidor con service role, tras validar la sesión.
--  * Las liquidaciones solo las inserta lotus_record_payout (service role).

-- ---------- Retenciones por cobro ----------
-- Retención en la fuente + ICA que practica la pasarela. `fee_cop` y `net_cop` (amount − fee) no cambian:
-- el neto del comercio es net_cop − withholding_cop y se calcula en lotus_merchant_balance.
alter table public.charges
  add column withholding_cop bigint not null default 0,
  add constraint charges_withholding_range check (withholding_cop >= 0);

-- Misma función con un parámetro opcional al final (p_withholding_cop, por defecto 0): las llamadas
-- existentes siguen funcionando. Se reemplaza la firma anterior para no dejar dos sobrecargas.
drop function public.lotus_apply_charge(uuid, integer, timestamptz, bigint, text, text, timestamptz);

create function public.lotus_apply_charge(
  p_subscription_id uuid,
  p_installment_no integer,
  p_due_at timestamptz,
  p_fee_cop bigint,
  p_status text,
  p_provider_ref text,
  p_next_charge_at timestamptz,
  p_withholding_cop bigint default 0
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.subscriptions;
  v_charge_id uuid;
  v_attempt integer;
  v_title text;
  v_paid integer;
begin
  if p_status not in ('aprobada', 'fallida') then
    raise exception 'invalid_charge_status';
  end if;

  select * into v_sub from public.subscriptions where id = p_subscription_id for update;
  if not found then raise exception 'subscription_not_found'; end if;
  if v_sub.status not in ('activa', 'pendiente') then raise exception 'subscription_not_chargeable'; end if;

  -- Reintento del mismo evento del proveedor: devuelve la cuota ya registrada.
  if p_provider_ref is not null then
    select id into v_charge_id from public.charges
      where provider = v_sub.provider and provider_ref = p_provider_ref;
    if found then return v_charge_id; end if;
  end if;

  if v_sub.installments is not null and p_installment_no > v_sub.installments then
    raise exception 'installment_out_of_range';
  end if;
  if p_installment_no <> v_sub.charges_paid + 1 then
    raise exception 'installment_out_of_order';
  end if;
  if p_fee_cop < 0 or p_fee_cop >= v_sub.amount_cop then raise exception 'invalid_fee'; end if;
  if coalesce(p_withholding_cop, 0) < 0 or p_fee_cop + coalesce(p_withholding_cop, 0) >= v_sub.amount_cop then
    raise exception 'invalid_withholding';
  end if;

  select coalesce(max(attempt), 0) + 1 into v_attempt
    from public.charges where subscription_id = p_subscription_id and installment_no = p_installment_no;

  insert into public.charges
    (subscription_id, link_id, user_id, installment_no, attempt, due_at, amount_cop, fee_cop, withholding_cop,
     status, provider, provider_ref, paid_at)
  values
    (p_subscription_id, v_sub.link_id, v_sub.user_id, p_installment_no, v_attempt, p_due_at, v_sub.amount_cop,
     case when p_status = 'aprobada' then p_fee_cop else 0 end,
     case when p_status = 'aprobada' then coalesce(p_withholding_cop, 0) else 0 end,
     p_status, v_sub.provider, p_provider_ref,
     case when p_status = 'aprobada' then now() end)
  returning id into v_charge_id;

  if p_status = 'aprobada' then
    select title into v_title from public.payment_links where id = v_sub.link_id;
    insert into public.transactions
      (user_id, occurred_at, amount_cop, method, status, direction, customer, description, source, charge_id)
    values
      (v_sub.user_id, now(), v_sub.amount_cop, 'Link', 'aprobada', 'recibida', v_sub.payer_name,
       v_title || ' · cuota ' || p_installment_no || coalesce('/' || v_sub.installments, ''),
       case when v_sub.provider = 'mock' then 'mock' else 'provider' end, v_charge_id);

    v_paid := v_sub.charges_paid + 1;
    update public.subscriptions
       set charges_paid = v_paid,
           status = case when installments is not null and v_paid >= installments then 'completada' else status end,
           next_charge_at = case when installments is not null and v_paid >= installments then null else p_next_charge_at end
     where id = p_subscription_id;
  end if;

  return v_charge_id;
end;
$$;
revoke all on function public.lotus_apply_charge(uuid, integer, timestamptz, bigint, text, text, timestamptz, bigint) from public, anon, authenticated;
grant execute on function public.lotus_apply_charge(uuid, integer, timestamptz, bigint, text, text, timestamptz, bigint) to service_role;

-- ---------- Datos de liquidación del comercio ----------
create table public.merchant_payout_accounts (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  holder_name     text not null,
  document_type   text not null,
  document_number text not null,   -- SENSIBLE: no legible con `authenticated`
  bank_name       text not null,
  account_type    text not null,
  account_number  text not null,   -- SENSIBLE: no legible con `authenticated`
  -- Últimos 4 dígitos, derivados por la base: es lo único de la cuenta que llega a la pantalla.
  account_last4   text generated always as (right(account_number, 4)) stored,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint payout_accounts_holder_len  check (char_length(btrim(holder_name)) between 3 and 120),
  constraint payout_accounts_holder_chars check (holder_name !~ '[[:cntrl:]]'),
  constraint payout_accounts_doc_type    check (document_type in ('CC', 'CE', 'NIT', 'PP')),
  constraint payout_accounts_doc_number  check (document_number ~ '^[A-Za-z0-9]{5,15}$'),
  constraint payout_accounts_bank_len    check (char_length(btrim(bank_name)) between 2 and 60),
  constraint payout_accounts_bank_chars  check (bank_name !~ '[[:cntrl:]]'),
  constraint payout_accounts_acct_type   check (account_type in ('ahorros', 'corriente')),
  constraint payout_accounts_acct_number check (account_number ~ '^[0-9]{6,20}$')
);
create trigger payout_accounts_touch before update on public.merchant_payout_accounts
  for each row execute function public.touch_updated_at();

alter table public.merchant_payout_accounts enable row level security;
revoke all on public.merchant_payout_accounts from anon, authenticated;
-- Solo columnas no sensibles. `select *` o pedir document_number / account_number falla con
-- «permission denied»: el cliente debe listar columnas. No hay grants de escritura: guarda el servidor.
grant select (user_id, holder_name, document_type, bank_name, account_type, account_last4, created_at, updated_at)
  on public.merchant_payout_accounts to authenticated;
create policy "payout_accounts_select_own" on public.merchant_payout_accounts
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------- Liquidaciones ----------
create table public.payouts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete restrict, -- el dinero no se pierde en cascada
  amount_cop      bigint not null check (amount_cop > 0),
  reference       text not null,
  idempotency_key text not null unique,
  created_by      uuid not null,       -- administrador que la registró
  created_at      timestamptz not null default now(),
  constraint payouts_reference_len check (char_length(btrim(reference)) between 1 and 120),
  constraint payouts_reference_chars check (reference !~ '[[:cntrl:]]'),
  constraint payouts_key_len check (char_length(idempotency_key) between 8 and 200)
);
create index payouts_user_idx on public.payouts (user_id, created_at desc);

alter table public.payouts enable row level security;
revoke all on public.payouts from anon, authenticated;
grant select (id, user_id, amount_cop, reference, created_at) on public.payouts to authenticated;
create policy "payouts_select_own" on public.payouts
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------- Saldo ----------
-- SECURITY INVOKER a propósito: con la sesión del comercio RLS solo deja ver sus filas; con service
-- role se ve todo. Además, un comercio que pida el saldo de otro recibe un error explícito.
create or replace function public.lotus_merchant_balance(
  p_user_id uuid,
  p_release_days integer,
  p_now timestamptz default now()
) returns table (
  total_cop bigint,
  available_cop bigint,
  in_transit_cop bigint,
  paid_out_cop bigint,
  approved_charges_cop bigint,
  fees_cop bigint,
  withholding_cop bigint
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_gross bigint; v_fees bigint; v_wh bigint; v_matured bigint; v_immature bigint; v_paid bigint;
begin
  if p_release_days is null or p_release_days < 0 then raise exception 'invalid_release_days'; end if;
  if (select auth.uid()) is not null and (select auth.uid()) <> p_user_id then
    raise exception 'forbidden';
  end if;

  select coalesce(sum(c.amount_cop), 0),
         coalesce(sum(c.fee_cop), 0),
         coalesce(sum(c.withholding_cop), 0),
         coalesce(sum(c.amount_cop - c.fee_cop - c.withholding_cop)
                  filter (where coalesce(c.paid_at, c.created_at) + make_interval(days => p_release_days) <= p_now), 0),
         coalesce(sum(c.amount_cop - c.fee_cop - c.withholding_cop)
                  filter (where coalesce(c.paid_at, c.created_at) + make_interval(days => p_release_days) > p_now), 0)
    into v_gross, v_fees, v_wh, v_matured, v_immature
    from public.charges c
   where c.user_id = p_user_id and c.status = 'aprobada';

  select coalesce(sum(p.amount_cop), 0) into v_paid from public.payouts p where p.user_id = p_user_id;

  return query select
    (v_matured + v_immature - v_paid)::bigint,          -- total, con signo (un reembolso posterior puede dejarlo negativo)
    greatest(0, v_matured - v_paid)::bigint,            -- disponible: nunca negativo
    v_immature::bigint,                                  -- en camino
    v_paid::bigint,
    v_gross::bigint, v_fees::bigint, v_wh::bigint;
end;
$$;
revoke all on function public.lotus_merchant_balance(uuid, integer, timestamptz) from public, anon;
grant execute on function public.lotus_merchant_balance(uuid, integer, timestamptz) to authenticated, service_role;

-- Comercios con saldo (para el panel de administración). Solo service role.
create or replace function public.lotus_payable_merchants(
  p_release_days integer,
  p_now timestamptz default now()
) returns table (user_id uuid, total_cop bigint, available_cop bigint, in_transit_cop bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with per_user as (
    select c.user_id,
           coalesce(sum(c.amount_cop - c.fee_cop - c.withholding_cop)
                    filter (where coalesce(c.paid_at, c.created_at) + make_interval(days => p_release_days) <= p_now), 0) as matured,
           coalesce(sum(c.amount_cop - c.fee_cop - c.withholding_cop)
                    filter (where coalesce(c.paid_at, c.created_at) + make_interval(days => p_release_days) > p_now), 0) as immature
      from public.charges c
     where c.status = 'aprobada'
     group by c.user_id
  ), paid as (
    select p.user_id, sum(p.amount_cop) as paid from public.payouts p group by p.user_id
  )
  select u.user_id,
         (u.matured + u.immature - coalesce(p.paid, 0))::bigint,
         greatest(0, u.matured - coalesce(p.paid, 0))::bigint,
         u.immature::bigint
    from per_user u left join paid p using (user_id)
   where greatest(0, u.matured - coalesce(p.paid, 0)) > 0
   order by 3 desc;
$$;
revoke all on function public.lotus_payable_merchants(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.lotus_payable_merchants(integer, timestamptz) to service_role;

-- ---------- Registrar una liquidación (solo service role) ----------
-- Idempotente por p_idempotency_key: repetirla devuelve la liquidación ya creada sin crear otra.
-- Serializa por comercio (bloqueo consultivo) para que dos liquidaciones simultáneas no superen el disponible.
create or replace function public.lotus_record_payout(
  p_user_id uuid,
  p_amount_cop bigint,
  p_reference text,
  p_idempotency_key text,
  p_admin_id uuid,
  p_release_days integer
) returns public.payouts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.payouts;
  v_available bigint;
  v_row public.payouts;
begin
  if p_user_id is null or p_admin_id is null then raise exception 'invalid_payout'; end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'invalid_idempotency_key'; end if;
  if p_amount_cop is null or p_amount_cop <= 0 then raise exception 'invalid_amount'; end if;
  if p_reference is null or char_length(btrim(p_reference)) = 0 then raise exception 'invalid_reference'; end if;

  perform pg_advisory_xact_lock(hashtextextended('lotus_payout:' || p_user_id::text, 0));

  select * into v_existing from public.payouts where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.user_id <> p_user_id then raise exception 'idempotency_key_conflict'; end if;
    return v_existing;
  end if;

  select b.available_cop into v_available from public.lotus_merchant_balance(p_user_id, p_release_days) b;
  if p_amount_cop > v_available then raise exception 'amount_exceeds_available'; end if;

  insert into public.payouts (user_id, amount_cop, reference, idempotency_key, created_by)
  values (p_user_id, p_amount_cop, btrim(p_reference), p_idempotency_key, p_admin_id)
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.lotus_record_payout(uuid, bigint, text, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.lotus_record_payout(uuid, bigint, text, text, uuid, integer) to service_role;
