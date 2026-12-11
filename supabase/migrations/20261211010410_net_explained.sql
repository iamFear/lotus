-- MP-05 · Neto explicado (docs/SPEC.md B-25).
--
--  1. `charges`: lo que Mercado Pago reporta del cobro aprobado además de comisión y retenciones
--     (que ya existen en `fee_cop` y `withholding_cop`):
--       * mp_net_cop        neto que informa la pasarela (`transaction_details.net_received_amount`), solo para
--                           conciliar: el neto que muestra Lotus es siempre monto − comisión − retenciones.
--       * money_release_at  fecha en que el dinero queda disponible (`money_release_date`).
--       * sandbox           true = cobro de prueba (sandbox de Mercado Pago). Los cobros de Mercado Pago que ya
--                           existen son todos de prueba (dinero real exige una aprobación aparte), por eso se marcan.
--     El IVA de la comisión NO se guarda: la pasarela informa la comisión con IVA incluido y sin desglose, así que
--     se deriva al leer (comisión − comisión / 1,19) con la misma regla en la base, en pruebas y en pantalla.
--  2. `lotus_set_charge_details`: guarda esos datos por (proveedor, referencia). Idempotente: un dato nulo
--     no borra uno ya guardado. Solo para el servidor.
--  3. `transactions`: reembolsos y contracargos son movimientos propios, ligados al cobro original
--     (`parent_id`), con el valor devuelto en `amount_cop` (siempre positivo; el signo lo da `kind`).
--  4. `lotus_record_reversal`: registra un reembolso (total o parcial) o un contracargo sobre un cobro
--     aprobado. Idempotente por `reversal_ref`; la suma de lo revertido nunca supera el cobro. Aún no la
--     llama ninguna ruta (en sandbox no hay forma de recibirlos de punta a punta); queda lista y probada.

-- ---------- charges ----------
alter table public.charges
  add column if not exists mp_net_cop bigint,
  add column if not exists money_release_at timestamptz,
  add column if not exists sandbox boolean not null default false;

alter table public.charges drop constraint if exists charges_mp_net_range;
alter table public.charges
  add constraint charges_mp_net_range check (mp_net_cop is null or (mp_net_cop >= 0 and mp_net_cop <= amount_cop));

update public.charges set sandbox = true where provider = 'mercadopago' and sandbox = false;

create or replace function public.lotus_set_charge_details(
  p_provider text,
  p_provider_ref text,
  p_mp_net_cop bigint,
  p_money_release_at timestamptz,
  p_sandbox boolean
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if p_provider_ref is null or btrim(p_provider_ref) = '' then raise exception 'provider_ref_required'; end if;
  update public.charges
     set mp_net_cop       = coalesce(p_mp_net_cop, mp_net_cop),
         money_release_at = coalesce(p_money_release_at, money_release_at),
         sandbox          = coalesce(p_sandbox, sandbox)
   where provider = p_provider and provider_ref = p_provider_ref and status = 'aprobada';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- ---------- transactions: reembolsos y contracargos ----------
alter table public.transactions
  add column if not exists kind text not null default 'cobro',
  add column if not exists parent_id uuid references public.transactions(id) on delete cascade,
  add column if not exists reversal_ref text;

alter table public.transactions drop constraint if exists transactions_kind_check;
alter table public.transactions
  add constraint transactions_kind_check check (kind in ('cobro', 'reembolso', 'contracargo'));
alter table public.transactions drop constraint if exists transactions_parent_check;
alter table public.transactions
  add constraint transactions_parent_check check ((kind = 'cobro') = (parent_id is null));

create index if not exists transactions_parent_idx on public.transactions (parent_id) where parent_id is not null;
create unique index if not exists transactions_reversal_ref_key on public.transactions (reversal_ref) where reversal_ref is not null;

create or replace function public.lotus_record_reversal(
  p_parent_tx uuid,
  p_kind text,
  p_amount_cop bigint,
  p_occurred_at timestamptz default null,
  p_ref text default null
) returns table (out_tx_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent public.transactions;
  v_existing uuid;
  v_done bigint;
  v_id uuid;
begin
  if p_kind not in ('reembolso', 'contracargo') then raise exception 'invalid_reversal_kind'; end if;
  if p_amount_cop is null or p_amount_cop <= 0 then raise exception 'invalid_reversal_amount'; end if;

  -- Bloquea el cobro original: dos reversos simultáneos no pueden pasarse del monto entre los dos.
  select * into v_parent from public.transactions where id = p_parent_tx for update;
  if not found then raise exception 'parent_not_found'; end if;
  if v_parent.kind <> 'cobro' or v_parent.direction <> 'recibida' or v_parent.status <> 'aprobada' then
    raise exception 'parent_not_reversible';
  end if;

  if p_ref is not null then
    select id into v_existing from public.transactions where reversal_ref = p_ref;
    if found then return query select v_existing, false; return; end if;
  end if;

  select coalesce(sum(amount_cop), 0) into v_done from public.transactions where parent_id = p_parent_tx;
  if v_done + p_amount_cop > v_parent.amount_cop then raise exception 'reversal_exceeds_charge'; end if;

  insert into public.transactions
    (user_id, occurred_at, amount_cop, method, status, direction, customer, description, source, charge_id,
     kind, parent_id, reversal_ref)
  values
    (v_parent.user_id, coalesce(p_occurred_at, now()), p_amount_cop, v_parent.method, 'reembolso', 'enviada',
     v_parent.customer,
     (case p_kind when 'reembolso' then 'Reembolso' else 'Contracargo' end) || coalesce(' · ' || v_parent.description, ''),
     v_parent.source, null, p_kind, p_parent_tx, p_ref)
  returning id into v_id;

  return query select v_id, true;
end;
$$;

revoke all on function public.lotus_set_charge_details(text, text, bigint, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.lotus_record_reversal(uuid, text, bigint, timestamptz, text) from public, anon, authenticated;
grant execute on function public.lotus_set_charge_details(text, text, bigint, timestamptz, boolean) to service_role;
grant execute on function public.lotus_record_reversal(uuid, text, bigint, timestamptz, text) to service_role;
