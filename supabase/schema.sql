-- Lotus · schema Supabase (producción futura)
-- Ejecutar en Supabase > SQL Editor cuando conectes el proyecto.
-- El MVP actual funciona en modo local (localStorage). Este schema es el paso a producción.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  business_name text,
  created_at timestamptz default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  occurred_at timestamptz not null,
  amount_cop integer not null check (amount_cop >= 0),
  method text not null check (method in ('Tarjeta','PSE','Nequi','Bre-B','Link')),
  status text not null check (status in ('aprobada','pendiente','fallida','reembolso')),
  direction text not null check (direction in ('recibida','enviada')),
  customer text,
  description text,
  created_at timestamptz default now()
);
create index if not exists idx_tx_user_date on public.transactions (user_id, occurred_at desc);

alter table public.profiles enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all using (auth.uid() = id);

drop policy if exists "own transactions" on public.transactions;
create policy "own transactions" on public.transactions for all using (auth.uid() = user_id);
