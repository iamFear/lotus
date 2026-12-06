-- HISTÓRICO (6 dic 2026): la fuente de verdad del esquema ahora es supabase/migrations/ (ordenadas por
-- fecha; son las que se aplican a la base). Este archivo queda como referencia de la primera versión de B1
-- y NO incluye links, suscripciones ni cobros. No lo ejecutes sobre una base que ya tiene las migraciones.
--
-- Lotus · esquema Supabase (etapa B1: Auth + perfiles + movimientos con RLS)
-- Ejecutar en Supabase > SQL Editor (o como migración). Es idempotente.
-- La demo local (localStorage) no usa este esquema.
--
-- Principios:
--  * Nada de lo que escribe el cliente puede dar acceso a filas ajenas (RLS en todas las tablas).
--  * El perfil lo crea un trigger desde auth.users; el cliente nunca inserta ni borra perfiles.
--  * Los movimientos de pago solo se escriben desde el servidor con la service role (B-03).
--  * La validación de datos vive también en la base: la API de Auth es pública, así que un
--    registro que salte la app igual debe cumplir estas restricciones.

-- ---------- profiles ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text not null,
  first_name    text not null,
  last_name     text not null,
  phone         text not null,
  business_name text,
  created_at    timestamptz not null default now(),
  constraint profiles_email_len      check (char_length(email) between 3 and 254),
  constraint profiles_first_name_len check (char_length(btrim(first_name)) between 1 and 80),
  constraint profiles_last_name_len  check (char_length(btrim(last_name)) between 1 and 80),
  -- celular colombiano normalizado: +57 3XX XXX XXXX
  -- sin dígitos, símbolos de marcado ni caracteres de control (la API de Auth es pública)
  constraint profiles_first_name_chars check (first_name !~ '[0-9<>&"`{}\[\]|;:@#$%^*=+~/\\[:cntrl:]]'),
  constraint profiles_last_name_chars  check (last_name  !~ '[0-9<>&"`{}\[\]|;:@#$%^*=+~/\\[:cntrl:]]'),
  constraint profiles_phone_format   check (phone ~ '^\+573[0-9]{9}$'),
  constraint profiles_business_len   check (business_name is null or char_length(business_name) <= 120)
);

create unique index if not exists profiles_email_key on public.profiles (lower(email));

-- ---------- transactions ----------
create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  occurred_at timestamptz not null,
  amount_cop  integer not null check (amount_cop >= 0),
  method      text not null check (method in ('Tarjeta','PSE','Nequi','Bre-B','Link')),
  status      text not null check (status in ('aprobada','pendiente','fallida','reembolso')),
  direction   text not null check (direction in ('recibida','enviada')),
  customer    text,
  description text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_tx_user_date on public.transactions (user_id, occurred_at desc);

-- ---------- Alta automática del perfil ----------
-- Lee los metadatos que envía signUp({ options: { data } }). Si faltan o son inválidos, las
-- restricciones de profiles abortan el registro (no queda un usuario sin perfil).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, first_name, last_name, phone, business_name)
  values (
    new.id,
    new.email,
    btrim(coalesce(new.raw_user_meta_data ->> 'first_name', '')),
    btrim(coalesce(new.raw_user_meta_data ->> 'last_name', '')),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'business_name', '')), '')
  );
  return new;
end;
$$;

-- Mantiene profiles.email alineado si el usuario cambia su correo en Auth.
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();

-- Una función security definer en `public` queda expuesta como RPC: se cierra el acceso.
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Privilegios (mínimos) ----------
revoke all on public.profiles     from anon, authenticated;
revoke all on public.transactions from anon, authenticated;

-- Perfil: el usuario lee el suyo y edita solo estas columnas (no email, no id).
grant select on public.profiles to authenticated;
grant update (first_name, last_name, phone, business_name) on public.profiles to authenticated;

-- Movimientos: el usuario solo lee los suyos. Las escrituras las hace el servidor (service role).
grant select on public.transactions to authenticated;

-- ---------- RLS ----------
alter table public.profiles     enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "own profile" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "own transactions" on public.transactions;
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated
  using ((select auth.uid()) = user_id);
