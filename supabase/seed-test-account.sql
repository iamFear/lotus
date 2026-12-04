-- Lotus · cuenta de testing con datos de prueba (SOLO para validar el dashboard).
-- Reemplaza __TEST_PASSWORD__ por una contraseña propia ANTES de ejecutar y no la subas al repo.
-- Crea 1 usuario confirmado + 3.000 movimientos reproducibles (setseed) repartidos en 365 días,
-- lo que obliga al dashboard a paginar (PostgREST devuelve máximo 1.000 filas por petición).
-- Para borrarla: delete from auth.users where email = 'testing@lotus-test.invalid';  (cascada a perfil y movimientos)

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-0000000000aa', 'authenticated', 'authenticated',
  'testing@lotus-test.invalid', extensions.crypt('__TEST_PASSWORD__', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}',
  '{"first_name":"Tester","last_name":"Lotus","phone":"+573001112233","business_name":"Negocio de Prueba"}',
  now(), now(), '', '', '', '')
on conflict (id) do nothing;

select setseed(0.42);
delete from public.transactions where user_id = 'dddddddd-0000-4000-8000-0000000000aa';
insert into public.transactions (user_id, occurred_at, amount_cop, method, status, direction, customer, description)
select 'dddddddd-0000-4000-8000-0000000000aa',
  now() - make_interval(secs => x.d * 365 * 86400),
  (round((45000 + power(x.a, 1.6) * 600000) / 100) * 100)::int,
  (array['Tarjeta','PSE','Nequi','Bre-B','Link'])[1 + floor(x.m * 5)::int],
  case when x.s < 0.87 then 'aprobada' when x.s < 0.92 then 'pendiente' when x.s < 0.97 then 'fallida' else 'reembolso' end,
  case when x.t < 0.78 then 'recibida' else 'enviada' end,
  (array['Café Cultor','Hotel Casa Palma','Agencia Andina','Tienda Nómada','Librería Central','Restaurante Brasa'])[1 + floor(x.c * 6)::int],
  (array['Pago de reserva','Compra online','Mensualidad','Link de pago WhatsApp','Checkout web'])[1 + floor(x.k * 5)::int]
from (select random() s, random() d, random() m, random() a, random() t, random() c, random() k from generate_series(1, 3000)) x;
