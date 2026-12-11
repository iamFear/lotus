-- MP-06 · Planes y límites del comercio (docs/SPEC.md B-23).
--
--  * `profiles.plan_simulated`: plan que un administrador simula en SU cuenta para probar límites. Nulo = el plan
--    por defecto (beta: Premium). El cliente NO puede escribirla (el UPDATE de `authenticated` está limitado por
--    columnas y esta no figura); solo el servidor, con service role y tras verificar que el usuario es administrador.
--    La lectura la ve el dueño de su perfil, pero el servidor la ignora si no es administrador.
--  * `plan_interest`: interés de un comercio en un plan de pago («Quiero este plan»). Una fila por (comercio, plan).
--    El comercio solo ve las suyas; inserta las suyas (RLS) sin poder repetir ni modificar ni borrar.
--  * `lotus_plan_usage`: uso del comercio (links activos, suscriptores activos y monto cobrado del mes en Bogotá).
--    SECURITY INVOKER a propósito: con la sesión del comercio RLS solo deja ver sus filas; con service role se ve todo.
--
-- Definiciones de «activo» (las mismas que usa el servidor en src/lib/plan/usage.ts):
--   link activo         = payment_links.status = 'activo'
--   suscriptor activo   = subscriptions.status in ('activa','pendiente') (las que ocupan el cupo único por correo)
--   monto cobrado       = suma de charges aprobadas con fecha de pago (o de creación) dentro del mes calendario de Bogotá

alter table public.profiles add column if not exists plan_simulated text;
alter table public.profiles drop constraint if exists profiles_plan_simulated_check;
alter table public.profiles
  add constraint profiles_plan_simulated_check check (plan_simulated is null or plan_simulated in ('gratis', 'premium', 'pro'));
-- Sin GRANT UPDATE (plan_simulated) a authenticated: ver 20261204162640 (solo nombre, apellido, celular y negocio).

-- ---------- Interés en un plan ----------
create table if not exists public.plan_interest (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  plan       text not null,
  created_at timestamptz not null default now(),
  constraint plan_interest_plan check (plan in ('premium', 'pro')),
  constraint plan_interest_one_per_plan unique (user_id, plan)
);

revoke all on public.plan_interest from anon, authenticated;
grant select on public.plan_interest to authenticated;
grant insert (user_id, plan) on public.plan_interest to authenticated;
alter table public.plan_interest enable row level security;

drop policy if exists "plan_interest_select_own" on public.plan_interest;
drop policy if exists "plan_interest_insert_own" on public.plan_interest;
create policy "plan_interest_select_own" on public.plan_interest
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "plan_interest_insert_own" on public.plan_interest
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- ---------- Uso del mes ----------
create or replace function public.lotus_plan_usage(
  p_user_id uuid,
  p_now timestamptz default now()
) returns table (
  active_links bigint,
  active_subscribers bigint,
  month_collected_cop bigint
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := date_trunc('month', p_now at time zone 'America/Bogota');
  v_start timestamptz := v_local at time zone 'America/Bogota';
  v_end   timestamptz := (v_local + interval '1 month') at time zone 'America/Bogota';
begin
  if (select auth.uid()) is not null and (select auth.uid()) <> p_user_id then
    raise exception 'forbidden';
  end if;

  return query
  select
    (select count(*) from public.payment_links l where l.user_id = p_user_id and l.status = 'activo'),
    (select count(*) from public.subscriptions s where s.user_id = p_user_id and s.status in ('activa', 'pendiente')),
    (select coalesce(sum(c.amount_cop), 0)::bigint
       from public.charges c
      where c.user_id = p_user_id
        and c.status = 'aprobada'
        and coalesce(c.paid_at, c.created_at) >= v_start
        and coalesce(c.paid_at, c.created_at) <  v_end);
end;
$$;

revoke all on function public.lotus_plan_usage(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.lotus_plan_usage(uuid, timestamptz) to authenticated, service_role;

-- ---------- Comisión de Lotus del plan (B-23, B-25) ----------
-- Plan Gratis: 1 % sobre cada cobro aprobado, distinta de la comisión de Mercado Pago. `fee_cop` sigue siendo la
-- comisión TOTAL (Mercado Pago con IVA + Lotus): así el saldo por liquidar y las métricas no cambian. `lotus_fee_cop`
-- guarda la parte de Lotus para mostrarla como línea propia en el neto explicado; la de Mercado Pago (con IVA) es
-- fee_cop − lotus_fee_cop. Cobros anteriores y planes sin comisión: 0.
alter table public.charges add column if not exists lotus_fee_cop bigint not null default 0;
alter table public.charges drop constraint if exists charges_lotus_fee_range;
alter table public.charges
  add constraint charges_lotus_fee_range check (lotus_fee_cop >= 0 and lotus_fee_cop <= fee_cop);

create or replace function public.lotus_set_charge_lotus_fee(
  p_provider text,
  p_provider_ref text,
  p_lotus_fee_cop bigint
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if p_provider_ref is null or btrim(p_provider_ref) = '' then raise exception 'provider_ref_required'; end if;
  if p_lotus_fee_cop is null or p_lotus_fee_cop < 0 then raise exception 'invalid_fee'; end if;
  update public.charges
     set lotus_fee_cop = p_lotus_fee_cop
   where provider = p_provider and provider_ref = p_provider_ref and status = 'aprobada';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.lotus_set_charge_lotus_fee(text, text, bigint) from public, anon, authenticated;
grant execute on function public.lotus_set_charge_lotus_fee(text, text, bigint) to service_role;
