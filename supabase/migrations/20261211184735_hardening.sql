-- MP-07 · parte 1 · Endurecimiento (docs/SPEC.md B-27 b y c). Idempotente: se puede volver a ejecutar.
--
--  (b) Límite de intentos compartido entre instancias serverless, sin infraestructura nueva.
--      * `rate_limits`: contadores por (llave, ventana fija). La llave es un HASH (sha256 con pepper de servidor):
--        nunca se guarda una IP, un correo ni un token en claro.
--      * `lotus_rate_hit(llave, límite, ventana)`: UPSERT atómico de un intento; dice si cabe y cuánto esperar.
--        SECURITY DEFINER, search_path vacío, solo service_role. RLS activada y SIN políticas: ningún rol de cliente
--        puede leer ni escribir la tabla.
--      * Limpieza: la propia función purga filas viejas de vez en cuando (≈1 de cada 50 llamadas) y `lotus_rate_purge`
--        puede llamarla la conciliación horaria. Las ventanas permitidas son de hasta 1 día, por eso se conservan 2 días.
--  (c) Tope de links activos en la base. Hoy `authenticated` puede insertar en payment_links y pasar a `activo` un link
--      desde la API del cliente, saltándose el límite que el servidor comprueba en las acciones. El servidor mantiene
--      `profiles.max_active_links` (nulo = sin tope) sincronizada con el plan real; un trigger lo aplica a quien escribe
--      con rol `authenticated`. service_role (servidor) y roles de administración no se ven afectados. El error es el
--      código estable `plan_link_limit`, que las acciones del servidor traducen al diálogo de límite.

-- ---------- (b) rate_limits ----------
create table if not exists public.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (key, window_start),
  constraint rate_limits_key_len check (char_length(key) between 1 and 200)
);
create index if not exists rate_limits_window_idx on public.rate_limits (window_start);

revoke all on public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.rate_limits to service_role;
alter table public.rate_limits enable row level security; -- sin políticas a propósito

create or replace function public.lotus_rate_hit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now   timestamptz := clock_timestamp();
  v_start timestamptz;
  v_end   timestamptz;
  v_count integer;
begin
  if p_key is null or char_length(p_key) not between 1 and 200 then raise exception 'invalid_key'; end if;
  if p_limit is null or p_limit < 1 then raise exception 'invalid_limit'; end if;
  if p_window_seconds is null or p_window_seconds not between 1 and 86400 then raise exception 'invalid_window'; end if;

  -- Ventana fija alineada al reloj: todas las instancias coinciden en el mismo cubo.
  v_start := to_timestamp(floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds);
  v_end   := v_start + make_interval(secs => p_window_seconds);

  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, v_start, 1)
  on conflict (key, window_start) do update set count = least(r.count + 1, 1000000)
  returning r.count into v_count;

  -- Limpieza ocasional (ventanas de hasta 1 día: 2 días de margen).
  if random() < 0.02 then
    delete from public.rate_limits where window_start < v_now - interval '2 days';
  end if;

  return query select v_count <= p_limit, greatest(1, ceil(extract(epoch from (v_end - v_now)))::integer);
end;
$$;

revoke all on function public.lotus_rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.lotus_rate_hit(text, integer, integer) to service_role;

create or replace function public.lotus_rate_purge(p_older_than interval default interval '2 days')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if p_older_than < interval '1 day' then raise exception 'invalid_interval'; end if;
  delete from public.rate_limits where window_start < now() - p_older_than;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.lotus_rate_purge(interval) from public, anon, authenticated;
grant execute on function public.lotus_rate_purge(interval) to service_role;

-- ---------- (c) tope de links activos ----------
-- Nulo = sin tope (beta: todos Premium). Sin GRANT UPDATE a authenticated: ver 20261204162640 (solo nombre, apellido,
-- celular y negocio). Solo el servidor (service role) la escribe, junto con `plan_simulated`.
alter table public.profiles add column if not exists max_active_links integer;
alter table public.profiles drop constraint if exists profiles_max_active_links_check;
alter table public.profiles
  add constraint profiles_max_active_links_check check (max_active_links is null or max_active_links >= 0);

-- SECURITY INVOKER a propósito: corre con el rol de quien escribe. Para `authenticated`, RLS ya limita a sus propias
-- filas (leer su perfil, contar sus links). Cualquier otro rol (service_role, postgres…) sale sin comprobar nada.
create or replace function public.lotus_enforce_link_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max integer;
  v_active bigint;
begin
  if current_user is distinct from 'authenticated' then return new; end if;
  if new.status is distinct from 'activo' then return new; end if;                    -- pausar/archivar: siempre
  if tg_op = 'UPDATE' and old.status is not distinct from 'activo' then return new; end if; -- ya contaba

  -- Serializa por comercio: dos altas simultáneas no leen el mismo conteo.
  perform pg_advisory_xact_lock(hashtextextended('lotus_link_limit:' || new.user_id::text, 0));

  select p.max_active_links into v_max from public.profiles p where p.id = new.user_id;
  if v_max is null then return new; end if;

  select count(*) into v_active from public.payment_links l
   where l.user_id = new.user_id and l.status = 'activo' and l.id is distinct from new.id;
  if v_active >= v_max then
    raise exception 'plan_link_limit' using errcode = 'P0001', hint = 'El plan del comercio no permite más links activos.';
  end if;
  return new;
end;
$$;

revoke all on function public.lotus_enforce_link_limit() from public, anon, authenticated;

drop trigger if exists payment_links_enforce_limit on public.payment_links;
create trigger payment_links_enforce_limit
  before insert or update of status on public.payment_links
  for each row execute function public.lotus_enforce_link_limit();
