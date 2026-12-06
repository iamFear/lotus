-- B2 · Links de suscripción (docs/SPEC.md B-08 a B-15).
--
-- Modelo: un comercio crea `payment_links` (valor, frecuencia, número de cobros). Un pagador abre el
-- link público y se suscribe: nace una `subscriptions` y cada cuota cobrada es una fila de `charges`
-- que se refleja en `transactions` (el dashboard). El proveedor de pagos es intercambiable: hoy un
-- mock (sin dinero ni tarjetas), mañana el adaptador real.
--
-- Principios (los mismos de B1):
--  * El comercio gestiona sus links desde el navegador bajo RLS, con privilegios por columna.
--  * Suscripciones, cuotas y movimientos de pago SOLO se escriben desde el servidor (service role,
--    B-03). El cliente nunca marca nada como pagado.
--  * El pagador (anónimo) solo puede LEER los datos públicos de un link, por la función
--    get_public_link, que no expone nada del comercio salvo su nombre comercial.
--  * Los importes siempre salen de la base, nunca del cliente.

-- ---------- Arreglos previos (revisión del 5 dic: S3 y S15) ----------
-- Si un alta de Auth no trae correo (teléfono, OAuth futuro) el trigger no debe abortar el cambio.
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

-- integer topa en ~2.147 M COP: los totales de links y cobros grandes necesitan bigint.
alter table public.transactions alter column amount_cop type bigint;
-- Origen del movimiento: 'demo' (sintético), 'mock' (proveedor de prueba), 'provider' (real).
alter table public.transactions
  add column if not exists source text not null default 'demo',
  add column if not exists charge_id uuid;
alter table public.transactions drop constraint if exists transactions_source_check;
alter table public.transactions
  add constraint transactions_source_check check (source in ('demo', 'mock', 'provider'));

-- ---------- payment_links ----------
create table public.payment_links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  -- Parte pública de la URL. Aleatoria (40 bits); el servidor reintenta ante una colisión.
  slug        text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  title       text not null,
  description text,
  amount_cop  bigint not null,             -- valor de CADA cuota
  frequency   text not null,
  installments integer,                    -- número de cobros; null = hasta que el pagador cancele
  status      text not null default 'activo',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Total comprometido cuando hay número de cobros (calculado por la base, no por el cliente).
  total_cop   bigint generated always as (
    case when installments is not null then amount_cop * installments end
  ) stored,
  constraint payment_links_slug_format  check (slug ~ '^[a-z0-9]{8,32}$'),
  constraint payment_links_title_len    check (char_length(btrim(title)) between 1 and 80),
  constraint payment_links_title_chars  check (title !~ '[[:cntrl:]]'),
  constraint payment_links_desc_len     check (description is null or char_length(description) <= 500),
  constraint payment_links_desc_chars   check (description is null or description !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'),
  constraint payment_links_amount_range check (amount_cop between 1500 and 20000000),
  constraint payment_links_frequency    check (frequency in ('semanal','quincenal','mensual','bimestral','trimestral','semestral','anual')),
  constraint payment_links_installments check (installments is null or installments between 1 and 120),
  constraint payment_links_status       check (status in ('activo','pausado','archivado'))
);
create index payment_links_user_idx on public.payment_links (user_id, created_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger payment_links_touch before update on public.payment_links
  for each row execute function public.touch_updated_at();

-- ---------- subscriptions ----------
create table public.subscriptions (
  id            uuid primary key default gen_random_uuid(),
  link_id       uuid not null references public.payment_links(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade, -- comercio dueño
  payer_name    text not null,
  payer_email   text not null,
  payer_phone   text,
  status        text not null default 'activa',
  -- Condiciones aceptadas por el pagador: copia del link al momento del alta (no cambian).
  amount_cop    bigint not null,
  frequency     text not null,
  installments  integer,
  charges_paid  integer not null default 0,
  started_at    timestamptz not null default now(),
  next_charge_at timestamptz,
  cancelled_at  timestamptz,
  provider      text not null,
  provider_ref  text,
  -- El pagador gestiona su suscripción con un token secreto; aquí solo vive su hash SHA-256.
  manage_token_hash text not null unique,
  terms_accepted_at timestamptz not null,
  created_at    timestamptz not null default now(),
  constraint subscriptions_name_len   check (char_length(btrim(payer_name)) between 1 and 120),
  constraint subscriptions_name_chars check (payer_name !~ '[[:cntrl:]]'),
  constraint subscriptions_email_len  check (char_length(payer_email) between 3 and 254),
  constraint subscriptions_phone_fmt  check (payer_phone is null or payer_phone ~ '^\+573[0-9]{9}$'),
  constraint subscriptions_status     check (status in ('pendiente','activa','completada','cancelada')),
  constraint subscriptions_amount     check (amount_cop > 0),
  constraint subscriptions_paid_range check (charges_paid >= 0 and (installments is null or charges_paid <= installments)),
  constraint subscriptions_hash_fmt   check (manage_token_hash ~ '^[0-9a-f]{64}$')
);
create index subscriptions_user_idx on public.subscriptions (user_id, created_at desc);
create index subscriptions_link_idx on public.subscriptions (link_id, created_at desc);
-- Un correo no puede tener dos suscripciones vivas al mismo link (frena duplicados y spam).
create unique index subscriptions_one_live_per_email
  on public.subscriptions (link_id, lower(payer_email))
  where status in ('pendiente','activa');

-- ---------- charges ----------
create table public.charges (
  id              uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  link_id         uuid not null references public.payment_links(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  installment_no  integer not null check (installment_no >= 1),
  attempt         integer not null default 1 check (attempt >= 1),
  due_at          timestamptz not null,
  amount_cop      bigint not null check (amount_cop > 0),
  fee_cop         bigint not null check (fee_cop >= 0),
  net_cop         bigint generated always as (amount_cop - fee_cop) stored,
  status          text not null,
  provider        text not null,
  provider_ref    text,
  paid_at         timestamptz,
  created_at      timestamptz not null default now(),
  constraint charges_status check (status in ('pendiente','aprobada','fallida','reembolsada')),
  unique (subscription_id, installment_no, attempt)
);
create index charges_user_idx on public.charges (user_id, created_at desc);
create index charges_link_idx on public.charges (link_id);
-- Idempotencia: el mismo identificador del proveedor (webhook repetido) no crea otra fila.
create unique index charges_provider_ref_key on public.charges (provider, provider_ref) where provider_ref is not null;
-- Una cuota se aprueba una sola vez por suscripción.
create unique index charges_one_approved on public.charges (subscription_id, installment_no) where status = 'aprobada';

alter table public.transactions
  add constraint transactions_charge_fk foreign key (charge_id) references public.charges(id) on delete set null;
create unique index transactions_charge_key on public.transactions (charge_id) where charge_id is not null;

-- ---------- Privilegios (mínimos) ----------
revoke all on public.payment_links, public.subscriptions, public.charges from anon, authenticated;

-- Links: el comercio lee los suyos, los crea y solo edita título, descripción y estado.
-- Valor, frecuencia y número de cobros son inmutables: los pagadores aceptaron esas condiciones.
grant select on public.payment_links to authenticated;
grant insert (user_id, title, description, amount_cop, frequency, installments) on public.payment_links to authenticated;
grant update (title, description, status) on public.payment_links to authenticated;

-- Suscripciones y cuotas: solo lectura para el comercio. Las escribe el servidor.
grant select on public.subscriptions, public.charges to authenticated;

-- ---------- RLS ----------
alter table public.payment_links enable row level security;
alter table public.subscriptions enable row level security;
alter table public.charges       enable row level security;

create policy "payment_links_select_own" on public.payment_links
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "payment_links_insert_own" on public.payment_links
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "payment_links_update_own" on public.payment_links
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "subscriptions_select_own" on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "charges_select_own" on public.charges
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------- Lectura pública de un link ----------
-- El checkout y la vista previa son anónimos. Devuelve solo lo que el pagador debe ver.
create or replace function public.get_public_link(p_slug text)
returns table (
  slug text, title text, description text, amount_cop bigint, frequency text,
  installments integer, total_cop bigint, status text, merchant_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.slug, l.title, l.description, l.amount_cop, l.frequency,
         l.installments, l.total_cop, l.status,
         coalesce(nullif(btrim(p.business_name), ''), btrim(p.first_name || ' ' || p.last_name)) as merchant_name
  from public.payment_links l
  join public.profiles p on p.id = l.user_id
  where l.slug = p_slug and l.status <> 'archivado'
  limit 1;
$$;
revoke all on function public.get_public_link(text) from public;
grant execute on function public.get_public_link(text) to anon, authenticated;

-- ---------- Escrituras de pago (solo service role) ----------

-- Registra el resultado de una cuota y, si se aprobó, la refleja en `transactions` y avanza la
-- suscripción. Idempotente por (proveedor, referencia) y estricta con el orden de las cuotas.
create or replace function public.lotus_apply_charge(
  p_subscription_id uuid,
  p_installment_no integer,
  p_due_at timestamptz,
  p_fee_cop bigint,
  p_status text,
  p_provider_ref text,
  p_next_charge_at timestamptz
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

  select coalesce(max(attempt), 0) + 1 into v_attempt
    from public.charges where subscription_id = p_subscription_id and installment_no = p_installment_no;

  insert into public.charges
    (subscription_id, link_id, user_id, installment_no, attempt, due_at, amount_cop, fee_cop,
     status, provider, provider_ref, paid_at)
  values
    (p_subscription_id, v_sub.link_id, v_sub.user_id, p_installment_no, v_attempt, p_due_at, v_sub.amount_cop,
     case when p_status = 'aprobada' then p_fee_cop else 0 end,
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

-- Alta de la suscripción con su primera cuota ya aprobada por el proveedor (misma transacción).
create or replace function public.lotus_start_subscription(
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
  p_charge_ref text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.payment_links;
  v_sub_id uuid;
begin
  select * into v_link from public.payment_links where id = p_link_id for share;
  if not found or v_link.status <> 'activo' then raise exception 'link_unavailable'; end if;

  insert into public.subscriptions
    (link_id, user_id, payer_name, payer_email, payer_phone, status, amount_cop, frequency, installments,
     provider, provider_ref, manage_token_hash, terms_accepted_at, next_charge_at)
  values
    (v_link.id, v_link.user_id, btrim(p_payer_name), lower(btrim(p_payer_email)), p_payer_phone, 'activa',
     v_link.amount_cop, v_link.frequency, v_link.installments,
     p_provider, p_provider_ref, p_manage_token_hash, p_terms_accepted_at, p_next_charge_at)
  returning id into v_sub_id;

  perform public.lotus_apply_charge(v_sub_id, 1, now(), p_fee_cop, 'aprobada', p_charge_ref, p_next_charge_at);
  return v_sub_id;
end;
$$;

-- Cancelación (por el comercio o por el pagador). Devuelve false si ya no estaba viva.
create or replace function public.lotus_cancel_subscription(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  update public.subscriptions
     set status = 'cancelada', cancelled_at = now(), next_charge_at = null
   where id = p_subscription_id and status in ('activa', 'pendiente');
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- Estas funciones mueven dinero (aunque sea de prueba): nadie salvo el servidor las ejecuta.
revoke all on function public.lotus_apply_charge(uuid, integer, timestamptz, bigint, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.lotus_start_subscription(uuid, text, text, text, text, text, text, timestamptz, bigint, timestamptz, text) from public, anon, authenticated;
revoke all on function public.lotus_cancel_subscription(uuid) from public, anon, authenticated;
grant execute on function public.lotus_apply_charge(uuid, integer, timestamptz, bigint, text, text, timestamptz) to service_role;
grant execute on function public.lotus_start_subscription(uuid, text, text, text, text, text, text, timestamptz, bigint, timestamptz, text) to service_role;
grant execute on function public.lotus_cancel_subscription(uuid) to service_role;
