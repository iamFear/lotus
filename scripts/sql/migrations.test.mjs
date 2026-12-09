import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";

// Prueba de las migraciones y de los permisos contra un Postgres embebido (PGlite), sin tocar Supabase.
// Simula lo mínimo de Supabase (roles anon/authenticated/service_role, auth.users, auth.uid()).
// Ejecutar: npm run test:sql
const dir = new URL("../../supabase/migrations/", import.meta.url).pathname;
const db = new PGlite();

// Entorno mínimo tipo Supabase
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
for (const f of fs.readdirSync(dir).sort()) { await db.exec(fs.readFileSync(dir + f, "utf8")); console.log("migración OK:", f); }

const as = async (role, uid, fn) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const denied = async (role, uid, sql, label) => {
  await assert.rejects(as(role, uid, () => db.query(sql)), (e) => { console.log("  ✓ denegado:", label, "→", e.message.slice(0, 70)); return true; });
};

// dos comercios
const mk = async (email, first) => (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('${email}', '{"first_name":"${first}","last_name":"Prueba","phone":"+573001234567","business_name":"Negocio ${first}"}') returning id`)).rows[0].id;
const A = await mk("a@x.co", "Alfa"), B = await mk("b@x.co", "Beta");
console.log("perfiles:", (await db.query("select count(*)::int n from public.profiles")).rows[0].n);

// --- comercio A crea link ---
const link = (await as("authenticated", A, () => db.query(
  `insert into public.payment_links (user_id,title,description,amount_cop,frequency,installments) values ('${A}','Plan','desc',50000,'mensual',3) returning id, slug, total_cop, status`))).rows[0];
console.log("link:", link);
assert.equal(Number(link.total_cop), 150000);
assert.match(link.slug, /^[0-9a-f]{10}$/);
const open = (await as("authenticated", A, () => db.query(`insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','Sin fin',1600,'anual') returning total_cop`))).rows[0];
assert.equal(open.total_cop, null);
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','Bajo mínimo',1599,'anual')`, "mínimo por cuota 1.600");

// --- aislamiento y privilegios ---
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${B}','Ajeno',5000,'mensual')`, "A no inserta links de B");
await denied("authenticated", A, `update public.payment_links set amount_cop = 1 where id='${link.id}'`, "monto inmutable");
await denied("authenticated", A, `update public.payment_links set frequency='anual' where id='${link.id}'`, "frecuencia inmutable");
await denied("authenticated", A, `update public.payment_links set installments=99 where id='${link.id}'`, "cuotas inmutables");
await denied("authenticated", A, `update public.payment_links set slug='hackeado1' where id='${link.id}'`, "slug inmutable");
await denied("authenticated", A, `delete from public.payment_links where id='${link.id}'`, "sin delete");
await denied("authenticated", A, `insert into public.subscriptions (link_id,user_id,payer_name,payer_email,provider,amount_cop,frequency,manage_token_hash,terms_accepted_at) values ('${link.id}','${A}','x','x@y.co','mock',1,'mensual','${"a".repeat(64)}',now())`, "cliente no inserta suscripciones");
await denied("authenticated", A, `insert into public.charges (subscription_id,link_id,user_id,installment_no,due_at,amount_cop,fee_cop,status,provider) values (gen_random_uuid(),'${link.id}','${A}',1,now(),1,0,'aprobada','mock')`, "cliente no inserta cuotas");
await denied("authenticated", A, `insert into public.transactions (user_id,occurred_at,amount_cop,method,status,direction) values ('${A}',now(),1,'Link','aprobada','recibida')`, "cliente no inserta movimientos");
await denied("authenticated", A, `select public.lotus_cancel_subscription(gen_random_uuid())`, "cliente no ejecuta lotus_cancel");
await denied("authenticated", A, `select public.lotus_start_subscription('${link.id}','n','e@e.co',null,'mock','r','${"b".repeat(64)}',now(),1,null,'c')`, "cliente no ejecuta lotus_start");
await denied("anon", null, `select * from public.payment_links`, "anon no lee links");
await denied("anon", null, `select public.lotus_apply_charge(gen_random_uuid(),1,now(),0,'aprobada',null,null)`, "anon no ejecuta lotus_apply_charge");
assert.equal((await as("authenticated", B, () => db.query(`select * from public.payment_links`))).rows.length, 0);
console.log("  ✓ B no ve links de A");

// --- lectura pública ---
const pub = (await as("anon", null, () => db.query(`select * from public.get_public_link('${link.slug}')`))).rows;
assert.equal(pub.length, 1);
assert.deepEqual(Object.keys(pub[0]).sort(), ["amount_cop","description","frequency","installments","merchant_name","slug","status","title","total_cop"]);
assert.equal(pub[0].merchant_name, "Negocio Alfa");
assert.equal((await as("anon", null, () => db.query(`select * from public.get_public_link('zzzzzzzzzz')`))).rows.length, 0);
await as("authenticated", A, () => db.query(`update public.payment_links set status='archivado' where id='${link.id}'`));
assert.equal((await as("anon", null, () => db.query(`select * from public.get_public_link('${link.slug}')`))).rows.length, 0);
await as("authenticated", A, () => db.query(`update public.payment_links set status='activo' where id='${link.id}'`));
console.log("  ✓ get_public_link: solo campos públicos, oculta archivados");

// --- flujo de pago (service role) ---
const svc = (sql) => as("service_role", null, () => db.query(sql));
const hash = (c) => c.repeat(64);
const sub = (await svc(`select public.lotus_start_subscription('${link.id}','Ana Pérez','Ana@Correo.co','+573111234567','mock','mock_sub_1','${hash("a")}',now(),3445,now() + interval '1 month','mock_ch_1') as id`)).rows[0].id;
let s = (await svc(`select * from public.subscriptions where id='${sub}'`)).rows[0];
assert.equal(s.charges_paid, 1); assert.equal(s.status, "activa"); assert.equal(s.payer_email, "ana@correo.co");
assert.equal(Number(s.amount_cop), 50000); assert.equal(s.installments, 3);
let tx = (await svc(`select * from public.transactions where user_id='${A}'`)).rows;
assert.equal(tx.length, 1); assert.equal(tx[0].source, "mock"); assert.match(tx[0].description, /cuota 1\/3/);
let ch = (await svc(`select * from public.charges`)).rows;
assert.equal(ch.length, 1); assert.equal(Number(ch[0].net_cop), 50000 - 3445);
console.log("  ✓ alta: suscripción + cuota 1 + movimiento en una transacción");

await assert.rejects(svc(`select public.lotus_start_subscription('${link.id}','Otra','ANA@correo.co',null,'mock','mock_sub_2','${hash("b")}',now(),3445,null,'mock_ch_2')`), /subscriptions_one_live_per_email|duplicate key/);
assert.equal((await svc(`select count(*)::int n from public.subscriptions`)).rows[0].n, 1);
assert.equal((await svc(`select count(*)::int n from public.transactions`)).rows[0].n, 1, "el alta fallida no deja movimiento huérfano");
console.log("  ✓ el mismo correo no se suscribe dos veces (y el fallo no deja basura)");

// idempotencia por referencia del proveedor
const again = (await svc(`select public.lotus_apply_charge('${sub}',1,now(),3445,'aprobada','mock_ch_1',null) as id`)).rows[0].id;
assert.equal(again, ch[0].id);
assert.equal((await svc(`select count(*)::int n from public.charges`)).rows[0].n, 1);
console.log("  ✓ evento repetido (misma referencia) no duplica");

// orden estricto
await assert.rejects(svc(`select public.lotus_apply_charge('${sub}',3,now(),3445,'aprobada','c3',null)`), /installment_out_of_order/);
await assert.rejects(svc(`select public.lotus_apply_charge('${sub}',1,now(),3445,'aprobada','c-otra',null)`), /installment_out_of_order/);
await assert.rejects(svc(`select public.lotus_apply_charge('${sub}',2,now(),50000,'aprobada','c2x',null)`), /invalid_fee/);
console.log("  ✓ cuotas en orden y comisión válida");

// cuota 2 rechazada, reintento aprobado
await svc(`select public.lotus_apply_charge('${sub}',2,now(),0,'fallida',null,null)`);
s = (await svc(`select * from public.subscriptions where id='${sub}'`)).rows[0];
assert.equal(s.charges_paid, 1); assert.equal(s.status, "activa");
await svc(`select public.lotus_apply_charge('${sub}',2,now(),3445,'aprobada','mock_ch_2b',now() + interval '2 month')`);
ch = (await svc(`select installment_no, attempt, status from public.charges order by installment_no, attempt`)).rows;
assert.deepEqual(ch.map((c) => `${c.installment_no}.${c.attempt}:${c.status}`), ["1.1:aprobada", "2.1:fallida", "2.2:aprobada"]);
console.log("  ✓ cuota rechazada → reintento queda como intento 2");

// cuota 3 completa la suscripción
await svc(`select public.lotus_apply_charge('${sub}',3,now(),3445,'aprobada','mock_ch_3',now() + interval '3 month')`);
s = (await svc(`select * from public.subscriptions where id='${sub}'`)).rows[0];
assert.equal(s.status, "completada"); assert.equal(s.charges_paid, 3); assert.equal(s.next_charge_at, null);
await assert.rejects(svc(`select public.lotus_apply_charge('${sub}',4,now(),3445,'aprobada','c4',null)`), /subscription_not_chargeable/);
assert.equal((await svc(`select count(*)::int n from public.transactions where user_id='${A}'`)).rows[0].n, 3);
assert.equal((await svc(`select count(*)::int n from public.transactions where charge_id is not null`)).rows[0].n, 3);
console.log("  ✓ última cuota → completada, sin más cobros; 3 movimientos enlazados");

// comercio ve lo suyo; B no
assert.equal((await as("authenticated", A, () => db.query(`select * from public.subscriptions`))).rows.length, 1);
assert.equal((await as("authenticated", A, () => db.query(`select * from public.charges`))).rows.length, 4);
assert.equal((await as("authenticated", B, () => db.query(`select * from public.subscriptions`))).rows.length, 0);
assert.equal((await as("authenticated", B, () => db.query(`select * from public.charges`))).rows.length, 0);
assert.equal((await as("authenticated", B, () => db.query(`select * from public.transactions`))).rows.length, 0);
console.log("  ✓ aislamiento A/B en suscripciones, cuotas y movimientos");

// cancelación + re-suscripción permitida tras cancelar
const sub2 = (await svc(`select public.lotus_start_subscription('${link.id}','Ana','ana@correo.co',null,'mock','mock_sub_9','${hash("c")}',now(),3445,now() + interval '1 month','mock_ch_9') as id`)).rows[0].id;
assert.equal((await svc(`select public.lotus_cancel_subscription('${sub2}') as r`)).rows[0].r, true);
assert.equal((await svc(`select public.lotus_cancel_subscription('${sub2}') as r`)).rows[0].r, false);
await assert.rejects(svc(`select public.lotus_apply_charge('${sub2}',2,now(),3445,'aprobada','x',null)`), /subscription_not_chargeable/);
const sub3 = (await svc(`select public.lotus_start_subscription('${link.id}','Ana','ana@correo.co',null,'mock','mock_sub_10','${hash("d")}',now(),3445,now() + interval '1 month','mock_ch_10') as id`)).rows[0].id;
assert.ok(sub3);
console.log("  ✓ cancelar es idempotente, no se cobra tras cancelar y se puede volver a suscribir");

// link pausado no acepta altas
await as("authenticated", A, () => db.query(`update public.payment_links set status='pausado' where id='${link.id}'`));
await assert.rejects(svc(`select public.lotus_start_subscription('${link.id}','Luis','luis@x.co',null,'mock','m','${hash("e")}',now(),3445,null,'c')`), /link_unavailable/);
console.log("  ✓ link pausado rechaza altas");

// restricciones de datos
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','x',1499,'mensual')`, "monto mínimo");
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','x',20000001,'mensual')`, "monto máximo");
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency,installments) values ('${A}','x',5000,'mensual',121)`, "cuotas máximo");
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','x',5000,'diaria')`, "frecuencia inválida");
await denied("authenticated", A, `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${A}','',5000,'mensual')`, "título vacío");
await denied("authenticated", A, `insert into public.payment_links (user_id,title,description,amount_cop,frequency) values ('${A}','x',E'mal\\u0007',5000,'mensual')`, "control en descripción");
await as("authenticated", A, () => db.query(`insert into public.payment_links (user_id,title,description,amount_cop,frequency) values ('${A}','x',E'línea1\\nlínea2',5000,'mensual')`));
console.log("  ✓ restricciones de datos (y la descripción admite saltos de línea)");

// amount_cop ahora admite totales grandes
await db.exec(`insert into public.transactions (user_id,occurred_at,amount_cop,method,status,direction) values ('${A}',now(),3000000000,'Link','aprobada','recibida')`);
console.log("  ✓ amount_cop bigint");
console.log("\nSQL: TODO OK");
