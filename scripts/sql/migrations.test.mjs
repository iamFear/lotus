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
// ===== B-16 / B-17: saldo, datos de liquidación y liquidaciones =====
const C = await mk("c@x.co", "Gamma");
const ADMIN = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
const linkC = (await as("authenticated", C, () => db.query(
  `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${C}','Plan C',100000,'mensual') returning id`))).rows[0].id;
// Cobro 1 (aprobado, hace 20 días), cobro 2 (aprobado, hoy), con retención; otra suscripción: cobro reembolsado y uno fallido.
const subC = (await svc(`select public.lotus_start_subscription('${linkC}','Cli Uno','uno@c.co',null,'mock','m_c1','${hash("1")}',now(),4867,now() + interval '1 month','mc_1') as id`)).rows[0].id;
await svc(`select public.lotus_apply_charge('${subC}',2,now(),4867,'aprobada','mc_2',now() + interval '2 month', 1000)`);
await svc(`update public.charges set paid_at = now() - interval '20 days' where provider_ref = 'mc_1'`);
const subC2 = (await svc(`select public.lotus_start_subscription('${linkC}','Cli Dos','dos@c.co',null,'mock','m_c2','${hash("2")}',now(),4867,now() + interval '1 month','mc_3') as id`)).rows[0].id;
await svc(`select public.lotus_apply_charge('${subC2}',2,now(),0,'fallida',null,null)`);
await svc(`update public.charges set status = 'reembolsada' where provider_ref = 'mc_3'`);
const bal = async (u, days, role = "service_role", uid = null) =>
  (await as(role, uid, () => db.query(`select * from public.lotus_merchant_balance('${u}', ${days})`))).rows[0];
let b0 = await bal(C, 0);
// Aprobados: cobro 1 = 100000−4867 = 95133; cobro 2 = 100000−4867−1000 = 94133. Reembolsado y fallido no suman.
assert.equal(Number(b0.approved_charges_cop), 200000);
assert.equal(Number(b0.fees_cop), 9734);
assert.equal(Number(b0.withholding_cop), 1000);
assert.equal(Number(b0.total_cop), 95133 + 94133);
assert.equal(Number(b0.available_cop), 95133 + 94133);
assert.equal(Number(b0.in_transit_cop), 0);
let b14 = await bal(C, 14);
assert.equal(Number(b14.available_cop), 95133, "a 14 días solo el cobro de hace 20 días está disponible");
assert.equal(Number(b14.in_transit_cop), 94133);
assert.equal(Number(b14.total_cop), 189266);
assert.equal(Number((await bal(C, 14, "authenticated", C)).total_cop), 189266);
console.log("  ✓ saldo: aprobados − comisión − retención; reembolsado y fallido no suman; disponible vs en camino (0 y 14 días)");

// el comercio solo consulta su propio saldo
await denied("authenticated", B, `select * from public.lotus_merchant_balance('${C}', 0)`, "B no consulta el saldo de C");
await denied("anon", null, `select * from public.lotus_merchant_balance('${C}', 0)`, "anon no consulta saldos");
await denied("authenticated", C, `select * from public.lotus_payable_merchants(0)`, "comercio no lista comercios con saldo");
await denied("authenticated", C, `update public.charges set withholding_cop = 0 where user_id='${C}'`, "comercio no edita retenciones");
await assert.rejects(svc(`select public.lotus_apply_charge('${subC}',3,now(),99000,'aprobada','mc_x',null,1000)`), /invalid_withholding/);

// liquidaciones: idempotencia, tope y bloqueo de roles
const pay = (amount, ref, key, days = 14) =>
  svc(`select * from public.lotus_record_payout('${C}', ${amount}, '${ref}', '${key}', '${ADMIN}', ${days})`);
const p1 = (await pay(50000, "TRF-001", "key-pago-0001")).rows[0];
const p1b = (await pay(50000, "TRF-001", "key-pago-0001")).rows[0];
assert.equal(p1.id, p1b.id);
assert.equal((await svc(`select count(*)::int n from public.payouts where user_id='${C}'`)).rows[0].n, 1);
assert.equal(Number((await bal(C, 14)).available_cop), 45133);
assert.equal(Number((await bal(C, 14)).paid_out_cop), 50000);
console.log("  ✓ liquidar dos veces con la misma clave crea una sola liquidación");
await assert.rejects(pay(45134, "TRF-002", "key-pago-0002"), /amount_exceeds_available/);
await assert.rejects(pay(0, "TRF-002", "key-pago-0003"), /invalid_amount/);
await assert.rejects(pay(1000, "   ", "key-pago-0004"), /invalid_reference/);
await assert.rejects(svc(`select * from public.lotus_record_payout('${B}', 1000, 'X', 'key-pago-0001', '${ADMIN}', 14)`), /idempotency_key_conflict/);
await pay(45133, "TRF-003", "key-pago-0005");
assert.equal(Number((await bal(C, 14)).available_cop), 0);
await assert.rejects(pay(1, "TRF-004", "key-pago-0006"), /amount_exceeds_available/);
// con 0 días el cobro de hoy también está disponible: 94133 − 0 liquidado extra
assert.equal(Number((await bal(C, 0)).available_cop), 189266 - 95133);
// un reembolso posterior no deja el disponible negativo; el total conserva el signo
await svc(`update public.charges set status = 'reembolsada' where provider_ref = 'mc_1'`);
const neg = await bal(C, 14);
assert.equal(Number(neg.available_cop), 0);
assert.equal(Number(neg.total_cop), 94133 - 95133);
console.log("  ✓ liquidación mayor al disponible rechazada; reembolso posterior: disponible ≥ 0 y total con signo");
await denied("authenticated", C, `select * from public.lotus_record_payout('${C}', 1000, 'X', 'key-pago-9999', '${C}', 0)`, "comercio no ejecuta lotus_record_payout");
await denied("anon", null, `select * from public.lotus_record_payout('${C}', 1000, 'X', 'key-pago-9999', '${C}', 0)`, "anon no ejecuta lotus_record_payout");
await denied("authenticated", C, `insert into public.payouts (user_id,amount_cop,reference,idempotency_key,created_by) values ('${C}',1,'x','key-manual-001','${C}')`, "comercio no inserta liquidaciones");
await denied("authenticated", C, `delete from public.payouts where user_id='${C}'`, "comercio no borra liquidaciones");

// lista para el administrador
const payable = (await svc(`select * from public.lotus_payable_merchants(0)`)).rows;
assert.ok(payable.every((r) => Number(r.available_cop) > 0));
console.log("  ✓ lotus_payable_merchants solo trae comercios con disponible > 0");

// RLS de liquidaciones y cuentas
assert.equal((await as("authenticated", C, () => db.query(`select id, amount_cop, reference from public.payouts`))).rows.length, 2);
assert.equal((await as("authenticated", B, () => db.query(`select id from public.payouts`))).rows.length, 0);
await denied("authenticated", C, `select idempotency_key from public.payouts`, "comercio no lee la clave de idempotencia");
await svc(`insert into public.merchant_payout_accounts (user_id, holder_name, document_type, document_number, bank_name, account_type, account_number)
           values ('${C}', 'Gamma Prueba', 'CC', '1020304050', 'Bancolombia', 'ahorros', '12345678901234')`);
const acct = (await as("authenticated", C, () => db.query(`select holder_name, bank_name, account_last4 from public.merchant_payout_accounts`))).rows;
assert.equal(acct.length, 1);
assert.equal(acct[0].account_last4, "1234");
assert.equal((await as("authenticated", B, () => db.query(`select holder_name from public.merchant_payout_accounts`))).rows.length, 0);
await denied("authenticated", C, `select account_number from public.merchant_payout_accounts`, "ni el dueño lee account_number");
await denied("authenticated", C, `select document_number from public.merchant_payout_accounts`, "ni el dueño lee document_number");
await denied("authenticated", C, `select * from public.merchant_payout_accounts`, "select * pide columnas sensibles");
await denied("authenticated", C, `update public.merchant_payout_accounts set account_number = '99999999' where user_id='${C}'`, "comercio no edita su cuenta desde el cliente");
await denied("authenticated", B, `insert into public.merchant_payout_accounts (user_id, holder_name, document_type, document_number, bank_name, account_type, account_number) values ('${B}','Beta Prueba','CC','1020304050','Nequi','ahorros','12345678')`, "comercio no inserta cuentas desde el cliente");
await denied("anon", null, `select holder_name from public.merchant_payout_accounts`, "anon no lee cuentas");
const badAcct = (col, val) => svc(`insert into public.merchant_payout_accounts (user_id, holder_name, document_type, document_number, bank_name, account_type, account_number)
  values ('${B}', 'Beta Prueba', '${col === "dt" ? val : "CC"}', '${col === "dn" ? val : "1020304050"}', 'Nequi', '${col === "at" ? val : "ahorros"}', '${col === "an" ? val : "12345678"}')`);
for (const [c, v] of [["dt", "TI"], ["dn", "12"], ["dn", "12 345 678"], ["at", "vista"], ["an", "123"], ["an", "12-3456-78"], ["an", "1".repeat(21)]]) {
  await assert.rejects(badAcct(c, v), /violates check constraint/);
}
console.log("  ✓ datos bancarios: B no ve cuentas ni liquidaciones de C; nadie con authenticated lee documento ni número de cuenta; formatos validados");

// ===== MP-03: alta con id propio, retenciones reales, modo pendiente y cancelación efectiva =====
const uuid1 = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
const start14 = (email, hashChar, subId, wh, pending, ref = "mp_ch") =>
  svc(`select public.lotus_start_subscription('${linkC}','Cli MP','${email}',null,'mercadopago','mp_pre_${hashChar}','${hash(hashChar)}',now(),3000,now() + interval '1 month',${ref ? `'${ref}${hashChar}'` : "null"},${subId ? `'${subId}'` : "null"},${wh},${pending}) as id`);
// El id de la suscripción lo decide el servidor (va en la external_reference de Mercado Pago).
const mpSub = (await start14("mp1@c.co", "f", uuid1, 700, false)).rows[0].id;
assert.equal(mpSub, uuid1);
const mpCh = (await svc(`select fee_cop, withholding_cop, status, provider from public.charges where subscription_id='${mpSub}'`)).rows;
assert.equal(mpCh.length, 1);
assert.equal(Number(mpCh[0].fee_cop), 3000); assert.equal(Number(mpCh[0].withholding_cop), 700);
assert.equal(mpCh[0].provider, "mercadopago");
assert.equal((await svc(`select source from public.transactions where charge_id = (select id from public.charges where subscription_id='${mpSub}')`)).rows[0].source, "provider");
// Repetir el mismo envío (mismo id) no crea otra suscripción ni otro cobro.
await assert.rejects(start14("mp1@c.co", "f", uuid1, 700, false), /duplicate key|subscriptions_pkey/);
assert.equal((await svc(`select count(*)::int n from public.subscriptions where id='${uuid1}'`)).rows[0].n, 1);
assert.equal((await svc(`select count(*)::int n from public.charges where subscription_id='${uuid1}'`)).rows[0].n, 1);
// Las llamadas antiguas (11 argumentos) siguen funcionando con los valores por defecto.
const legacy = (await svc(`select public.lotus_start_subscription('${linkC}','Cli Legacy','legacy@c.co',null,'mock','m_leg','${hash("9")}',now(),3000,now() + interval '1 month','mleg_1') as id`)).rows[0].id;
assert.equal((await svc(`select charges_paid from public.subscriptions where id='${legacy}'`)).rows[0].charges_paid, 1);
console.log("  ✓ alta con id propio y retenciones reales; el reenvío con el mismo id no duplica; la firma antigua sigue valiendo");

// Pendiente: autorizada por la pasarela, primer pago sin confirmar → sin cobro, sin movimiento, sin próximo cobro.
const txBefore = (await svc(`select count(*)::int n from public.transactions`)).rows[0].n;
const pendId = (await db.query(`select gen_random_uuid() as id`)).rows[0].id;
await start14("pend@c.co", "7", pendId, 0, true, null);
const pend = (await svc(`select status, charges_paid, next_charge_at, provider_ref from public.subscriptions where id='${pendId}'`)).rows[0];
assert.equal(pend.status, "pendiente"); assert.equal(pend.charges_paid, 0); assert.equal(pend.next_charge_at, null);
assert.equal((await svc(`select count(*)::int n from public.charges where subscription_id='${pendId}'`)).rows[0].n, 0);
assert.equal((await svc(`select count(*)::int n from public.transactions`)).rows[0].n, txBefore, "el alta pendiente no crea movimiento");
await assert.rejects(start14("PEND@c.co", "8", null, 0, true, null), /subscriptions_one_live_per_email|duplicate key/);
// Una pendiente puede confirmarse después con lotus_apply_charge (lo hará la conciliación, MP-04).
await svc(`select public.lotus_apply_charge('${pendId}',1,now(),3000,'aprobada','mp_late_1',now() + interval '1 month', 600)`);
assert.equal((await svc(`select charges_paid from public.subscriptions where id='${pendId}'`)).rows[0].charges_paid, 1);
console.log("  ✓ alta pendiente: sin cobro ni movimiento; el correo sigue ocupado; admite la confirmación posterior");

// Cancelación efectiva: solicitada pero no confirmada = sigue viva y con la marca.
assert.equal((await svc(`select cancel_requested_at from public.subscriptions where id='${mpSub}'`)).rows[0].cancel_requested_at, null);
assert.equal((await svc(`select public.lotus_request_cancel('${mpSub}') as r`)).rows[0].r, true);
const req1 = (await svc(`select status, cancel_requested_at, cancelled_at from public.subscriptions where id='${mpSub}'`)).rows[0];
assert.equal(req1.status, "activa"); assert.ok(req1.cancel_requested_at); assert.equal(req1.cancelled_at, null);
assert.equal((await svc(`select public.lotus_request_cancel('${mpSub}') as r`)).rows[0].r, true);
const req2 = (await svc(`select cancel_requested_at from public.subscriptions where id='${mpSub}'`)).rows[0];
assert.equal(String(req2.cancel_requested_at), String(req1.cancel_requested_at), "la solicitud original se conserva");
assert.equal((await as("authenticated", C, () => db.query(`select cancel_requested_at from public.subscriptions where id='${mpSub}'`))).rows.length, 1);
assert.equal((await svc(`select public.lotus_cancel_subscription('${mpSub}') as r`)).rows[0].r, true);
assert.equal((await svc(`select status from public.subscriptions where id='${mpSub}'`)).rows[0].status, "cancelada");
assert.equal((await svc(`select public.lotus_request_cancel('${mpSub}') as r`)).rows[0].r, false, "ya cancelada: nada que solicitar");
await denied("authenticated", C, `select public.lotus_request_cancel('${pendId}')`, "cliente no ejecuta lotus_request_cancel");
await denied("anon", null, `select public.lotus_request_cancel('${pendId}')`, "anon no ejecuta lotus_request_cancel");
await denied("authenticated", C, `select public.lotus_start_subscription('${linkC}','n','e@e.co',null,'mercadopago','r','${hash("z")}',now(),1,null,'c','${uuid1}',0,false)`, "cliente no ejecuta lotus_start (firma nueva)");
await denied("authenticated", C, `update public.subscriptions set cancel_requested_at = null where id='${pendId}'`, "comercio no edita cancel_requested_at");
console.log("  ✓ cancelación: la solicitud no cancela, se conserva, solo la confirmación cancela; solo el servidor las ejecuta");

// ===== MP-04: avisos de la pasarela, cobro idempotente y estado de la suscripción =====
const recv = (key, topic = "payment", rid = "1001") =>
  svc(`select * from public.lotus_receive_payment_event('mercadopago','${key}','${topic}','payment.updated','${rid}','req-1','{"data":{"id":"${rid}"}}'::jsonb)`);
const ev1 = (await recv("k1")).rows[0];
assert.equal(ev1.is_new, true); assert.equal(ev1.status, "recibido");
const ev1b = (await recv("k1")).rows[0];
assert.equal(ev1b.is_new, false); assert.equal(ev1b.id, ev1.id);
assert.equal((await svc(`select count(*)::int n from public.payment_events`)).rows[0].n, 1);
// Solo uno gana el aviso; un error se puede volver a tomar; uno procesado no.
assert.equal((await svc(`select public.lotus_claim_payment_event('${ev1.id}') as r`)).rows[0].r, true);
assert.equal((await svc(`select public.lotus_claim_payment_event('${ev1.id}') as r`)).rows[0].r, false, "ya lo tiene otro (bloqueo vigente)");
await svc(`update public.payment_events set status='error', reason='mp_caido' where id='${ev1.id}'`);
assert.equal((await svc(`select public.lotus_claim_payment_event('${ev1.id}') as r`)).rows[0].r, true, "un evento en error se reintenta");
await svc(`update public.payment_events set locked_at = now() - interval '10 minutes' where id='${ev1.id}'`);
assert.equal((await svc(`select public.lotus_claim_payment_event('${ev1.id}') as r`)).rows[0].r, true, "bloqueo vencido se recupera");
await svc(`update public.payment_events set status='procesado' where id='${ev1.id}'`);
assert.equal((await svc(`select public.lotus_claim_payment_event('${ev1.id}') as r`)).rows[0].r, false, "procesado no se repite");
assert.equal((await svc(`select attempts from public.payment_events where id='${ev1.id}'`)).rows[0].attempts, 3);
console.log("  ✓ payment_events: clave única, un solo ganador, reintento de errores, bloqueo vencido");
await denied("authenticated", C, `select * from public.payment_events`, "comercio no lee payment_events");
await denied("anon", null, `select * from public.payment_events`, "anon no lee payment_events");
await denied("authenticated", C, `select * from public.lotus_receive_payment_event('mercadopago','kx','payment',null,'1',null,'{}'::jsonb)`, "cliente no ejecuta lotus_receive_payment_event");
await denied("authenticated", C, `select public.lotus_claim_payment_event(gen_random_uuid())`, "cliente no ejecuta lotus_claim_payment_event");
await denied("authenticated", C, `select * from public.lotus_record_provider_charge(gen_random_uuid(),'x','aprobada',0,0,now(),null)`, "cliente no ejecuta lotus_record_provider_charge");
await denied("authenticated", C, `select public.lotus_sync_subscription_state(gen_random_uuid(),'paused')`, "cliente no ejecuta lotus_sync_subscription_state");

// Cobro de la pasarela: número de cuota calculado en la base, idempotente, «fallido» tardío no revierte.
const link2 = (await as("authenticated", C, () => db.query(
  `insert into public.payment_links (user_id,title,amount_cop,frequency,installments) values ('${C}','Plan 2 cuotas',20000,'mensual',2) returning id`))).rows[0].id;
const sub4 = (await svc(`select public.lotus_start_subscription('${link2}','Cli Cuatro','cuatro@c.co',null,'mercadopago','mp_pre_4','${hash("4")}',now(),0,null,null,null,0,true) as id`)).rows[0].id;
const rec = (ref, st, paidAt = "now()") =>
  svc(`select * from public.lotus_record_provider_charge('${sub4}','${ref}','${st}',900,300,${paidAt},now() + interval '1 month')`);
const r1 = (await rec("pay_1", "aprobada", "now() - interval '3 days'")).rows[0];
assert.equal(r1.created, true);
const r1b = (await rec("pay_1", "aprobada")).rows[0];
assert.equal(r1b.created, false); assert.equal(r1b.out_charge_id, r1.out_charge_id);
const r1c = (await rec("pay_1", "fallida")).rows[0];
assert.equal(r1c.out_charge_id, r1.out_charge_id, "rechazado tardío no revierte el aprobado");
assert.equal((await svc(`select status from public.charges where id='${r1.out_charge_id}'`)).rows[0].status, "aprobada");
let s4 = (await svc(`select status, charges_paid from public.subscriptions where id='${sub4}'`)).rows[0];
assert.equal(s4.charges_paid, 1); assert.equal(s4.status, "pendiente");
const lag = (await svc(`select extract(day from now() - paid_at)::int d from public.charges where id='${r1.out_charge_id}'`)).rows[0].d;
assert.equal(lag, 3, "paid_at conserva la fecha de aprobación de la pasarela");
assert.equal((await svc(`select count(*)::int n from public.transactions where charge_id='${r1.out_charge_id}' and occurred_at < now() - interval '2 days'`)).rows[0].n, 1);
assert.equal(Number((await svc(`select withholding_cop from public.charges where id='${r1.out_charge_id}'`)).rows[0].withholding_cop), 300);
// Cuota 2 en un intento fallido y luego aprobada (otro pago de la pasarela): se completa.
const rf = (await rec("pay_2f", "fallida")).rows[0];
assert.equal(rf.created, true);
assert.equal((await svc(`select charges_paid from public.subscriptions where id='${sub4}'`)).rows[0].charges_paid, 1);
await rec("pay_2", "aprobada");
s4 = (await svc(`select status, charges_paid from public.subscriptions where id='${sub4}'`)).rows[0];
assert.equal(s4.charges_paid, 2); assert.equal(s4.status, "completada");
assert.equal((await svc(`select count(*)::int n from public.transactions where user_id='${C}' and charge_id in (select id from public.charges where subscription_id='${sub4}')`)).rows[0].n, 2);
await assert.rejects(rec("pay_3", "aprobada"), /subscription_not_chargeable/);
console.log("  ✓ lotus_record_provider_charge: idempotente, fallido tardío no revierte, fechas de la pasarela, cuotas en orden");

// Estado de la suscripción
const sub5 = (await svc(`select public.lotus_start_subscription('${link2}','Cli Cinco','cinco@c.co',null,'mercadopago','mp_pre_5','${hash("5")}',now(),0,null,null,null,0,true) as id`)).rows[0].id;
const sync = async (st) => (await svc(`select public.lotus_sync_subscription_state('${sub5}','${st}', now() + interval '1 month') as r`)).rows[0].r;
assert.equal(await sync("authorized"), true);
assert.equal((await svc(`select status from public.subscriptions where id='${sub5}'`)).rows[0].status, "activa");
assert.equal(await sync("authorized"), false, "repetir no cambia");
assert.equal(await sync("paused"), true);
assert.ok((await svc(`select paused_at from public.subscriptions where id='${sub5}'`)).rows[0].paused_at);
assert.equal(await sync("paused"), false);
assert.equal(await sync("authorized"), true, "reanudar limpia la pausa");
assert.equal((await svc(`select paused_at from public.subscriptions where id='${sub5}'`)).rows[0].paused_at, null);
assert.equal(await sync("finished"), false, "terminada sin todas las cuotas registradas no se completa");
assert.equal(await sync("cancelled"), true);
assert.equal(await sync("authorized"), false, "una cancelada no resucita");
assert.equal((await svc(`select status from public.subscriptions where id='${sub5}'`)).rows[0].status, "cancelada");
await assert.rejects(svc(`select public.lotus_sync_subscription_state('${sub5}','raro')`), /invalid_state/);
console.log("  ✓ lotus_sync_subscription_state: activa, pausa, cancelada y terminada sin resucitar");

// ---------- MP-05 · neto explicado (B-25) ----------
const chId = r1.out_charge_id;
await denied("authenticated", C, `select public.lotus_set_charge_details('mercadopago','pay_1',1,now(),true)`, "cliente no ejecuta lotus_set_charge_details");
await denied("authenticated", C, `select * from public.lotus_record_reversal(gen_random_uuid(),'reembolso',1)`, "cliente no ejecuta lotus_record_reversal");
let cd = (await svc(`select mp_net_cop, money_release_at, sandbox from public.charges where id='${chId}'`)).rows[0];
assert.equal(cd.mp_net_cop, null); assert.equal(cd.money_release_at, null); assert.equal(cd.sandbox, false);
assert.equal((await svc(`select public.lotus_set_charge_details('mercadopago','pay_1',18000,'2026-12-23T15:00:00Z',true) as r`)).rows[0].r, true);
cd = (await svc(`select mp_net_cop, money_release_at, sandbox from public.charges where id='${chId}'`)).rows[0];
assert.equal(Number(cd.mp_net_cop), 18000); assert.equal(cd.money_release_at.toISOString(), "2026-12-23T15:00:00.000Z"); assert.equal(cd.sandbox, true);
assert.equal((await svc(`select public.lotus_set_charge_details('mercadopago','pay_1',null,null,null) as r`)).rows[0].r, true);
cd = (await svc(`select mp_net_cop, sandbox from public.charges where id='${chId}'`)).rows[0];
assert.equal(Number(cd.mp_net_cop), 18000, "un dato nulo no borra el guardado"); assert.equal(cd.sandbox, true);
assert.equal((await svc(`select public.lotus_set_charge_details('mercadopago','no_existe',1,null,null) as r`)).rows[0].r, false);
assert.equal((await svc(`select public.lotus_set_charge_details('mercadopago','pay_2f',1,null,null) as r`)).rows[0].r, false, "un cobro fallido no lleva detalle");
await assert.rejects(svc(`select public.lotus_set_charge_details('mercadopago','pay_1',20001,null,null)`), /charges_mp_net_range/);
await assert.rejects(svc(`select public.lotus_set_charge_details('mercadopago','',1,null,null)`), /provider_ref_required/);
const ownCh = (await as("authenticated", C, () => db.query(`select fee_cop, withholding_cop, mp_net_cop, money_release_at, sandbox from public.charges where id='${chId}'`))).rows;
assert.equal(ownCh.length, 1, "el comercio lee el desglose de su cobro");
assert.equal((await as("authenticated", B, () => db.query(`select 1 from public.charges where id='${chId}'`))).rows.length, 0, "otro comercio no lo ve");
console.log("  ✓ lotus_set_charge_details: idempotente, un nulo no borra, neto ≤ monto, solo cobros aprobados, solo servidor");

const parentTx = (await svc(`select id from public.transactions where charge_id='${chId}'`)).rows[0].id;
const rev = (kind, amount, ref = null) => svc(`select * from public.lotus_record_reversal('${parentTx}','${kind}',${amount},'2026-12-08T15:00:00Z',${ref ? `'${ref}'` : "null"})`);
const rv1 = (await rev("reembolso", 5000, "rf_1")).rows[0];
assert.equal(rv1.created, true);
const rvRow = (await svc(`select * from public.transactions where id='${rv1.out_tx_id}'`)).rows[0];
assert.equal(rvRow.kind, "reembolso"); assert.equal(rvRow.parent_id, parentTx); assert.equal(rvRow.status, "reembolso");
assert.equal(rvRow.direction, "enviada"); assert.equal(Number(rvRow.amount_cop), 5000); assert.equal(rvRow.charge_id, null);
assert.match(rvRow.description, /^Reembolso · /); assert.equal(rvRow.user_id, C);
const rv1b = (await rev("reembolso", 5000, "rf_1")).rows[0];
assert.equal(rv1b.created, false); assert.equal(rv1b.out_tx_id, rv1.out_tx_id, "misma referencia: idempotente");
assert.equal((await rev("reembolso", 15000, "rf_2")).rows[0].created, true);
await assert.rejects(rev("contracargo", 1, "cb_x"), /reversal_exceeds_charge/);
await assert.rejects(rev("reembolso", 1), /reversal_exceeds_charge/);
assert.equal((await svc(`select count(*)::int n from public.transactions where parent_id='${parentTx}'`)).rows[0].n, 2);
await assert.rejects(rev("cobro", 1), /invalid_reversal_kind/);
await assert.rejects(rev("reembolso", 0), /invalid_reversal_amount/);
await assert.rejects(svc(`select * from public.lotus_record_reversal('${rvRow.id}','reembolso',1)`), /parent_not_reversible/);
await assert.rejects(svc(`select * from public.lotus_record_reversal(gen_random_uuid(),'reembolso',1)`), /parent_not_found/);
await assert.rejects(svc(`insert into public.transactions (user_id,occurred_at,amount_cop,method,status,direction,kind) values ('${C}',now(),1,'Link','reembolso','enviada','reembolso')`), /transactions_parent_check/);
await assert.rejects(svc(`update public.transactions set kind='raro' where id='${rvRow.id}'`), /transactions_kind_check/);
assert.equal((await as("authenticated", C, () => db.query(`select id from public.transactions where parent_id='${parentTx}'`))).rows.length, 2, "el comercio ve sus reversos");
assert.equal((await as("authenticated", B, () => db.query(`select id from public.transactions where parent_id='${parentTx}'`))).rows.length, 0, "otro comercio no");
// Un contracargo sobre un cobro sin reversos previos.
const tx2 = (await svc(`select t.id from public.transactions t where t.user_id='${C}' and t.charge_id is not null and t.id <> '${parentTx}' limit 1`)).rows[0].id;
const cbk = (await svc(`select * from public.lotus_record_reversal('${tx2}','contracargo',20000,null,'cb_1')`)).rows[0];
assert.equal(cbk.created, true);
assert.equal((await svc(`select kind from public.transactions where id='${cbk.out_tx_id}'`)).rows[0].kind, "contracargo");
console.log("  ✓ lotus_record_reversal: parcial, total, contracargo, idempotente, nunca supera el cobro, solo servidor");

// Migración idempotente: volver a correrla no rompe nada ni duplica columnas.
await db.exec(fs.readFileSync(dir + "20261211010410_net_explained.sql", "utf8"));
console.log("  ✓ migración MP-05 re-ejecutable");

// ---------- MP-05b · correo de confirmación (B-26) ----------
const claimMail = async (id) => (await svc(`select * from public.lotus_claim_confirmation_email('${id}')`)).rows;
const finishMail = async (id, ok, count = true) => (await svc(`select public.lotus_finish_confirmation_email('${id}', ${ok}, ${count}) as r`)).rows[0].r;
const mailRow = async (id) => (await svc(`select confirmation_sent_at, confirmation_claimed_at, confirmation_attempts from public.subscriptions where id='${id}'`)).rows[0];
const startMp = async (name, email, ref, pending = false) => (await svc(
  `select public.lotus_start_subscription('${link2}','${name}','${email}',null,'mercadopago','mp_pre_${ref}','${"ee" + ref.padStart(2, "0") + "f".repeat(60)}',now(),900,now() + interval '1 month',${pending ? "null" : `'pay_${ref}'`},null,300,${pending}) as id`)).rows[0].id;

// Un reclamo: solo el primero gana, y los datos no incluyen comisiones ni tarjeta.
const m6 = await startMp("Cli Seis", "seis@c.co", "6");
const c1 = await claimMail(m6);
assert.equal(c1.length, 1);
assert.equal(c1[0].out_payer_email, "seis@c.co"); assert.equal(c1[0].out_link_title, "Plan 2 cuotas");
assert.equal(c1[0].out_merchant_name, "Negocio Gamma"); assert.equal(Number(c1[0].out_amount_cop), 20000);
assert.equal(c1[0].out_frequency, "mensual"); assert.equal(c1[0].out_installments, 2); assert.ok(c1[0].out_paid_at);
assert.deepEqual(Object.keys(c1[0]).sort(), [
  "out_amount_cop", "out_frequency", "out_installments", "out_link_title", "out_merchant_name", "out_next_charge_at",
  "out_paid_at", "out_payer_email", "out_payer_name", "out_provider", "out_sandbox"]);
assert.equal((await claimMail(m6)).length, 0, "dos reclamos seguidos: solo el primero gana");
// Tras un envío correcto no se reclama más ni se puede deshacer.
assert.equal(await finishMail(m6, true), true);
assert.ok((await mailRow(m6)).confirmation_sent_at);
assert.equal((await claimMail(m6)).length, 0, "enviado: no se reclama de nuevo");
assert.equal(await finishMail(m6, false), false, "un fallo posterior no reabre un correo enviado");
assert.equal((await claimMail(m6)).length, 0);

// Tras un fallo se puede reintentar hasta el tope (5 intentos).
const m7 = await startMp("Cli Siete", "siete@c.co", "7");
for (let i = 1; i <= 5; i++) {
  assert.equal((await claimMail(m7)).length, 1, `intento ${i}: se puede reclamar`);
  assert.equal(await finishMail(m7, false), true);
  assert.equal((await mailRow(m7)).confirmation_attempts, i);
  assert.equal((await mailRow(m7)).confirmation_claimed_at, null, "el fallo libera el reclamo");
}
assert.equal((await claimMail(m7)).length, 0, "con 5 intentos fallidos ya no se reclama");
assert.equal((await mailRow(m7)).confirmation_sent_at, null);

// Un fallo «sin contar intento» (p. ej. no había destino) libera sin gastar uno.
const m8 = await startMp("Cli Ocho", "ocho@c.co", "8");
assert.equal((await claimMail(m8)).length, 1);
assert.equal(await finishMail(m8, false, false), true);
assert.equal((await mailRow(m8)).confirmation_attempts, 0);

// Reclamo vigente bloquea; vencido (proceso muerto) se retoma y cuenta como intento.
const m9 = await startMp("Cli Nueve", "nueve@c.co", "9");
assert.equal((await claimMail(m9)).length, 1);
assert.equal((await claimMail(m9)).length, 0, "reclamo vigente");
await svc(`update public.subscriptions set confirmation_claimed_at = now() - interval '11 minutes' where id='${m9}'`);
assert.equal((await claimMail(m9)).length, 1, "reclamo vencido se retoma");
assert.equal((await mailRow(m9)).confirmation_attempts, 1);

// Sin cuota aprobada (pendiente) o cancelada: nada que confirmar.
const mPend = await startMp("Cli Diez", "diez@c.co", "10", true);
assert.equal((await claimMail(mPend)).length, 0, "pendiente sin cuota aprobada");
assert.equal((await mailRow(mPend)).confirmation_claimed_at, null);
assert.equal((await claimMail(sub5)).length, 0, "cancelada sin cuota aprobada");
assert.equal((await claimMail("00000000-0000-4000-8000-000000000000")).length, 0, "id inexistente");
const mCanc = await startMp("Cli Once", "once@c.co", "11");
await svc(`select public.lotus_cancel_subscription('${mCanc}')`);
assert.equal((await claimMail(mCanc)).length, 0, "cancelada antes del correo: no se envía");

// Privilegios: solo el servidor.
await denied("authenticated", C, `select * from public.lotus_claim_confirmation_email('${m8}')`, "cliente no ejecuta lotus_claim_confirmation_email");
await denied("anon", null, `select * from public.lotus_claim_confirmation_email('${m8}')`, "anon no ejecuta lotus_claim_confirmation_email");
await denied("authenticated", C, `select public.lotus_finish_confirmation_email('${m8}', true)`, "cliente no ejecuta lotus_finish_confirmation_email");
await denied("anon", null, `select public.lotus_finish_confirmation_email('${m8}', true)`, "anon no ejecuta lotus_finish_confirmation_email");
await denied("authenticated", C, `update public.subscriptions set confirmation_sent_at = now() where id='${m8}'`, "comercio no edita confirmation_sent_at");

// Comisión de Lotus del plan (B-23/B-25): columna aparte, incluida en fee_cop, solo servidor.
await denied("authenticated", C, `select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',1)`, "cliente no ejecuta lotus_set_charge_lotus_fee");
const feeOf = async () => (await svc(`select fee_cop, lotus_fee_cop from public.charges where id='${chId}'`)).rows[0];
const before = await feeOf();
assert.equal(Number(before.lotus_fee_cop), 0, "por defecto 0");
assert.equal((await svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',1) as r`)).rows[0].r, true);
assert.equal(Number((await feeOf()).lotus_fee_cop), 1);
assert.equal((await svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',1) as r`)).rows[0].r, true, "idempotente");
assert.equal(Number((await feeOf()).fee_cop), Number(before.fee_cop), "no toca la comisión total");
assert.equal((await svc(`select public.lotus_set_charge_lotus_fee('mercadopago','no_existe',1) as r`)).rows[0].r, false);
assert.equal((await svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_2f',1) as r`)).rows[0].r, false, "un cobro fallido no lleva comisión de Lotus");
await assert.rejects(svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',${Number(before.fee_cop) + 1})`), /charges_lotus_fee_range/);
await assert.rejects(svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',-1)`), /invalid_fee/);
await assert.rejects(svc(`select public.lotus_set_charge_lotus_fee('mercadopago','',1)`), /provider_ref_required/);
await svc(`select public.lotus_set_charge_lotus_fee('mercadopago','pay_1',0)`);
console.log("  ✓ lotus_set_charge_lotus_fee: idempotente, ≤ comisión total, solo cobros aprobados, solo servidor");

// La migración se puede volver a ejecutar sin marcar como enviadas las suscripciones pendientes de correo.
await db.exec(fs.readFileSync(dir + "20261211115036_confirmation_email.sql", "utf8"));
assert.equal((await mailRow(m8)).confirmation_sent_at, null, "re-ejecutar no marca como enviado");
console.log("  ✓ correo de confirmación: reclamo atómico, un solo envío, reintento con tope, reclamo vencido, solo servidor");

// ---------- MP-06 · planes y límites (B-23) ----------
const P = await mk("p@x.co", "Plan"), Q = await mk("q@x.co", "Otro");
const NOW = "2026-12-15T12:00:00Z"; // mediodía UTC = 07:00 en Bogotá

// Columna plan_simulated: nadie del lado del cliente la escribe; solo el servidor.
assert.equal((await svc(`select plan_simulated from public.profiles where id='${P}'`)).rows[0].plan_simulated, null);
await denied("authenticated", P, `update public.profiles set plan_simulated='gratis' where id='${P}'`, "comercio no escribe plan_simulated (ni el suyo)");
await denied("anon", null, `update public.profiles set plan_simulated='gratis' where id='${P}'`, "anon no escribe plan_simulated");
await as("authenticated", P, () => db.query(`update public.profiles set first_name='Nuevo' where id='${P}'`));
console.log("  ✓ el comercio sigue editando sus datos permitidos (nombre) pero no plan_simulated");
await svc(`update public.profiles set plan_simulated='gratis' where id='${P}'`);
assert.equal((await as("authenticated", P, () => db.query(`select plan_simulated from public.profiles`))).rows[0].plan_simulated, "gratis");
assert.equal((await as("authenticated", Q, () => db.query(`select plan_simulated from public.profiles where id='${P}'`))).rows.length, 0, "otro no lee mi perfil");
for (const bad of ["a_medida", "Pro", ""]) {
  await assert.rejects(svc(`update public.profiles set plan_simulated='${bad}' where id='${P}'`), /profiles_plan_simulated_check/);
}
await svc(`update public.profiles set plan_simulated=null where id='${P}'`);
await svc(`update public.profiles set plan_simulated='pro' where id='${P}'`);
console.log("  ✓ plan_simulated: solo gratis/premium/pro (o nulo), solo servidor");

// plan_interest: constraints, RLS e idempotencia.
const ins = (u, plan) => `insert into public.plan_interest (user_id, plan) values ('${u}','${plan}')`;
await as("authenticated", P, () => db.query(ins(P, "premium")));
await assert.rejects(as("authenticated", P, () => db.query(ins(P, "premium"))), /plan_interest_one_per_plan|duplicate key/);
await as("authenticated", P, () => db.query(ins(P, "premium") + " on conflict (user_id, plan) do nothing"));
assert.equal((await svc(`select count(*)::int n from public.plan_interest where user_id='${P}'`)).rows[0].n, 1, "pulsar dos veces no duplica");
for (const bad of ["gratis", "a_medida", "Pro"]) {
  await assert.rejects(as("authenticated", P, () => db.query(ins(P, bad))), /plan_interest_plan|violates check/);
}
await as("authenticated", P, () => db.query(ins(P, "pro")));
assert.equal((await as("authenticated", P, () => db.query(`select * from public.plan_interest`))).rows.length, 2);
assert.equal((await as("authenticated", Q, () => db.query(`select * from public.plan_interest`))).rows.length, 0, "otro comercio no ve mi interés");
await denied("authenticated", Q, ins(P, "premium") + " on conflict (user_id, plan) do nothing", "otro no escribe interés a nombre de P");
await denied("authenticated", Q, ins(P, "pro"), "otro no inserta interés de P");
await denied("authenticated", P, `update public.plan_interest set plan='pro' where user_id='${P}'`, "el comercio no edita su interés");
await denied("authenticated", P, `delete from public.plan_interest where user_id='${P}'`, "el comercio no borra su interés");
await denied("anon", null, `select * from public.plan_interest`, "anon no lee plan_interest");
await denied("anon", null, ins(P, "pro"), "anon no inserta plan_interest");
console.log("  ✓ plan_interest: checks, una fila por plan, idempotente, RLS (solo las suyas), sin update ni delete");

// Uso del mes: links activos, suscriptores vivos y monto cobrado del mes calendario de Bogotá.
const mkLink = async (title, status = "activo") => {
  const id = (await as("authenticated", P, () => db.query(
    `insert into public.payment_links (user_id,title,amount_cop,frequency,installments) values ('${P}','${title}',20000,'mensual',6) returning id`))).rows[0].id;
  if (status !== "activo") await as("authenticated", P, () => db.query(`update public.payment_links set status='${status}' where id='${id}'`));
  return id;
};
const lA = await mkLink("Activo 1"), lB = await mkLink("Activo 2");
await mkLink("Pausado", "pausado"); await mkLink("Archivado", "archivado");
const usage = async (as_, uid, target, now = NOW) => (await as(as_, uid, () => db.query(`select * from public.lotus_plan_usage('${target}', '${now}')`))).rows[0];
let u0 = await usage("service_role", null, Q);
assert.deepEqual([u0.active_links, u0.active_subscribers, u0.month_collected_cop].map(Number), [0, 0, 0], "sin datos todo es 0");
assert.equal(Number((await usage("authenticated", P, P)).active_links), 2, "solo los links 'activo' cuentan (pausado y archivado no)");

const startP = async (n, link, pending = false) => (await svc(
  `select public.lotus_start_subscription('${link}','Pagador ${n}','pag${n}@c.co',null,'mercadopago','mp_pre_p${n}','${("p" + n).padEnd(64, "a").replace(/[^0-9a-f]/g, "a")}',now(),900,now() + interval '1 month',${pending ? "null" : `'pay_p${n}'`},null,300,${pending}) as id`)).rows[0].id;
const sp = [];
for (let i = 1; i <= 4; i++) sp.push(await startP(i, lA));
await startP(5, lB, true); // pendiente de primer pago: ocupa cupo
const spCanc = await startP(6, lB);
await svc(`select public.lotus_cancel_subscription('${spCanc}')`);
await svc(`update public.charges set paid_at='2026-10-10T15:00:00Z' where subscription_id='${spCanc}'`); // otro mes: no cuenta
// Fechas de pago en los bordes del mes de diciembre de 2026 en Bogotá (UTC−5).
const paidAt = ["2026-12-01T04:59:59Z", "2026-12-01T05:00:00Z", "2027-01-01T04:59:59Z", "2027-01-01T05:00:00Z"];
for (let i = 0; i < 4; i++) await svc(`update public.charges set paid_at='${paidAt[i]}' where subscription_id='${sp[i]}' and status='aprobada'`);
await svc(`select public.lotus_apply_charge('${sp[1]}',2,now(),0,'fallida',null,null)`); // una fallida no suma
await svc(`update public.charges set paid_at='${paidAt[1]}' where subscription_id='${sp[1]}' and status='fallida'`);
const u1 = await usage("authenticated", P, P);
assert.equal(Number(u1.active_links), 2);
assert.equal(Number(u1.active_subscribers), 5, "4 activas + 1 pendiente; la cancelada no cuenta");
assert.equal(Number(u1.month_collected_cop), 40000, "solo las aprobadas del 1 dic 00:00 al 31 dic 23:59:59 (Bogotá): 2 × $20.000");
// Cambio de mes (Bogotá): el 1 de enero a las 00:30 en Bogotá (05:30Z) ya es otro mes aunque en UTC sea el mismo día.
const jan = await usage("service_role", null, P, "2027-01-01T05:30:00Z");
assert.equal(Number(jan.month_collected_cop), 20000, "enero: solo el cobro del 1 de enero 00:00 Bogotá");
const dec31 = await usage("service_role", null, P, "2027-01-01T04:30:00Z"); // 23:30 del 31 dic en Bogotá, pero ya 1 ene en UTC
assert.equal(Number(dec31.month_collected_cop), 40000, "23:30 del 31 dic en Bogotá sigue siendo diciembre");
// Aislamiento y privilegios.
await denied("authenticated", Q, `select * from public.lotus_plan_usage('${P}')`, "otro comercio no pide el uso de P");
const uQ = await usage("authenticated", Q, Q);
assert.deepEqual([uQ.active_links, uQ.active_subscribers, uQ.month_collected_cop].map(Number), [0, 0, 0]);
await denied("anon", null, `select * from public.lotus_plan_usage('${P}')`, "anon no ejecuta lotus_plan_usage");
console.log("  ✓ lotus_plan_usage: definiciones de activo, mes de Bogotá (bordes y cambio de mes), aislamiento y privilegios");

// La migración se puede volver a ejecutar sin perder datos.
await db.exec(fs.readFileSync(dir + "20261211122348_plan_limits.sql", "utf8"));
assert.equal((await svc(`select count(*)::int n from public.plan_interest where user_id='${P}'`)).rows[0].n, 2);
assert.equal((await svc(`select plan_simulated from public.profiles where id='${P}'`)).rows[0].plan_simulated, "pro");
console.log("  ✓ migración MP-06 re-ejecutable");


// =====================================================================================================
// MP-07 · parte 1 · endurecimiento (20261211140000_hardening.sql)
// =====================================================================================================
const HARD = "20261211140000_hardening.sql";
const hit = async (key, limit, win) => (await svc(`select * from public.lotus_rate_hit('${key}', ${limit}, ${win})`)).rows[0];

// --- (b) lotus_rate_hit ---
{
  const k = "k_exact";
  const out = [];
  for (let i = 0; i < 5; i++) out.push(await hit(k, 3, 86400));
  assert.deepEqual(out.map((r) => r.allowed), [true, true, true, false, false], "límite exacto: pasan 3, el 4.º y el 5.º no");
  assert.ok(out[3].retry_after_seconds >= 1 && out[3].retry_after_seconds <= 86400);
  assert.equal((await hit("k_otra", 3, 86400)).allowed, true, "otra llave, otro contador");
  assert.equal((await svc(`select count from public.rate_limits where key='${k}'`)).rows[0].count, 5);
  console.log("  ✓ lotus_rate_hit: límite exacto, llaves independientes y retry_after");

  // Atómico: 25 intentos concurrentes con tope 7 → exactamente 7 permitidos.
  const burst = await Promise.all(Array.from({ length: 25 }, () => hit("k_burst", 7, 86400)));
  assert.equal(burst.filter((r) => r.allowed).length, 7, "UPSERT atómico: nunca se pasa del tope");
  assert.equal((await svc(`select count from public.rate_limits where key='k_burst'`)).rows[0].count, 25);
  console.log("  ✓ lotus_rate_hit: atómico bajo concurrencia");

  // Ventana: al pasar a la siguiente se reinicia (se espera más que la ventana de 1 s).
  assert.equal((await hit("k_win", 1, 1)).allowed, true);
  await new Promise((r) => setTimeout(r, 1150));
  assert.equal((await hit("k_win", 1, 1)).allowed, true, "nueva ventana, contador nuevo");
  assert.equal((await svc(`select count(*)::int n from public.rate_limits where key='k_win'`)).rows[0].n, 2, "una fila por ventana");
  console.log("  ✓ lotus_rate_hit: la ventana fija se reinicia");

  // Argumentos inválidos.
  for (const [args, why] of [["''", "llave vacía"], ["'a', 0, 60", "límite 0"], ["'a', 5, 0", "ventana 0"], ["'a', 5, 86401", "ventana > 1 día"]]) {
    const call = args.startsWith("'a'") ? `select * from public.lotus_rate_hit(${args})` : `select * from public.lotus_rate_hit('', 5, 60)`;
    await assert.rejects(svc(call), undefined, why);
  }
  console.log("  ✓ lotus_rate_hit: rechaza argumentos inválidos");

  // Permisos: solo service_role; la tabla no se lee ni se escribe desde el cliente; RLS activa y sin políticas.
  await denied("authenticated", A, `select * from public.lotus_rate_hit('x', 5, 60)`, "authenticated no ejecuta lotus_rate_hit");
  await denied("anon", null, `select * from public.lotus_rate_hit('x', 5, 60)`, "anon no ejecuta lotus_rate_hit");
  await denied("authenticated", A, `select * from public.rate_limits`, "authenticated no lee rate_limits");
  await denied("authenticated", A, `insert into public.rate_limits (key, window_start, count) values ('x', now(), 1)`, "authenticated no escribe rate_limits");
  await denied("anon", null, `select * from public.rate_limits`, "anon no lee rate_limits");
  await denied("authenticated", A, `select public.lotus_rate_purge()`, "authenticated no ejecuta lotus_rate_purge");
  const rls = (await db.query(`select relrowsecurity from pg_class where oid = 'public.rate_limits'::regclass`)).rows[0];
  assert.equal(rls.relrowsecurity, true, "RLS activada");
  assert.equal((await db.query(`select count(*)::int n from pg_policies where schemaname='public' and tablename='rate_limits'`)).rows[0].n, 0, "sin políticas");
  const fn = (await db.query(`select prosecdef, proconfig from pg_proc where proname='lotus_rate_hit'`)).rows[0];
  assert.equal(fn.prosecdef, true, "SECURITY DEFINER");
  assert.ok(fn.proconfig.some((c) => /^search_path=/.test(c)), "search_path fijado");
  console.log("  ✓ rate_limits: solo service_role, RLS sin políticas, SECURITY DEFINER con search_path vacío");

  // Purga.
  await svc(`insert into public.rate_limits (key, window_start, count) values ('k_viejo', now() - interval '3 days', 9), ('k_reciente', now() - interval '1 hour', 1)`);
  const purged = (await svc(`select public.lotus_rate_purge() as n`)).rows[0].n;
  assert.ok(purged >= 1);
  assert.equal((await svc(`select count(*)::int n from public.rate_limits where key='k_viejo'`)).rows[0].n, 0);
  assert.equal((await svc(`select count(*)::int n from public.rate_limits where key='k_reciente'`)).rows[0].n, 1);
  await assert.rejects(svc(`select public.lotus_rate_purge(interval '1 hour')`), undefined, "no deja purgar ventanas aún vigentes");
  console.log("  ✓ lotus_rate_purge: borra lo viejo, conserva lo reciente");
}

// --- (c) tope de links activos ---
{
  const R = await mk("r@x.co", "Rho"), S = await mk("s@x.co", "Sigma");
  const ins = (uid, title) => as("authenticated", uid, () => db.query(
    `insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${uid}','${title}',5000,'mensual') returning id`));
  const limitErr = (p) => assert.rejects(p, (e) => /plan_link_limit/.test(e.message));
  const setStatus = (uid, id, st) => as("authenticated", uid, () => db.query(`update public.payment_links set status='${st}' where id='${id}'`));

  // El cliente no puede escribir el tope.
  await denied("authenticated", R, `update public.profiles set max_active_links = 99 where id='${R}'`, "authenticated no escribe max_active_links");
  assert.equal((await svc(`select max_active_links from public.profiles where id='${R}'`)).rows[0].max_active_links, null, "por defecto sin tope");
  await assert.rejects(svc(`update public.profiles set max_active_links = -1 where id='${R}'`), undefined, "no admite negativos");

  // Sin tope (nulo): se crean los que sean.
  for (let i = 0; i < 3; i++) await ins(R, `Libre ${i}`);
  console.log("  ✓ max_active_links nulo: sin tope");

  // Tope 1: el 2.º alta desde el cliente falla con el código estable.
  await svc(`update public.profiles set max_active_links = 1 where id='${S}'`);
  const first = (await ins(S, "Primero")).rows[0].id;
  await limitErr(ins(S, "Segundo"));
  console.log("  ✓ authenticated con max_active_links=1: el 2.º insert falla con plan_link_limit");

  // Pausar y archivar siempre; reactivar solo si cabe; un link activo que cambia otros campos o se «reactiva» a sí mismo pasa.
  await setStatus(S, first, "pausado");
  const second = (await ins(S, "Segundo ahora sí")).rows[0].id; // el cupo quedó libre
  await limitErr(setStatus(S, first, "activo"));                // reactivar el pausado superaría el tope
  await as("authenticated", S, () => db.query(`update public.payment_links set title='Renombrado' where id='${second}'`));
  await setStatus(S, second, "activo");                         // activo → activo: no cambia el conteo
  await setStatus(S, second, "archivado");
  await setStatus(S, first, "activo");                          // con el cupo libre vuelve a caber
  await setStatus(S, first, "archivado");
  console.log("  ✓ pausar/archivar siempre; reactivar solo si cabe; editar y activo→activo no se bloquean");

  // Duplicar = insertar otro activo: bloqueado si no cabe. Cupo 0 bloquea hasta el primero.
  await svc(`update public.profiles set max_active_links = 0 where id='${S}'`);
  await limitErr(ins(S, "Con cupo cero"));
  // Bajar el tope por debajo del uso no rompe lo que ya está activo (solo frena las altas nuevas).
  await svc(`update public.profiles set max_active_links = 2 where id='${R}'`);
  await as("authenticated", R, () => db.query(`update public.payment_links set title='Sigue editable' where user_id='${R}'`));
  await limitErr(ins(R, "Cuarto"));
  console.log("  ✓ duplicar/insertar bloqueado sin cupo; bajar el tope no rompe lo ya activo");

  // service_role no se ve afectado por el tope.
  await svc(`insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${S}','Del servidor',5000,'mensual')`);
  await svc(`insert into public.payment_links (user_id,title,amount_cop,frequency) values ('${S}','Del servidor 2',5000,'mensual')`);
  assert.equal((await svc(`select count(*)::int n from public.payment_links where user_id='${S}' and status='activo'`)).rows[0].n, 2, "service_role supera el tope sin error");
  console.log("  ✓ service_role no se ve afectado por el tope");

  // Aislamiento: el tope de uno no toca a otro comercio.
  await ins(B, "B no tiene tope");
  const trg = (await db.query(`select tgname from pg_trigger where tgrelid='public.payment_links'::regclass and tgname='payment_links_enforce_limit'`)).rows;
  assert.equal(trg.length, 1);
  console.log("  ✓ el tope es por comercio; trigger presente");
}

// La migración de endurecimiento se puede volver a ejecutar sin perder datos.
await db.exec(fs.readFileSync(dir + HARD, "utf8"));
assert.equal((await svc(`select count(*)::int n from public.rate_limits where key='k_exact'`)).rows[0].n, 1);
assert.equal((await svc(`select count(*)::int n from public.payment_links where title='Del servidor'`)).rows[0].n, 1);
console.log("  ✓ migración MP-07 parte 1 re-ejecutable");

console.log("\nSQL: TODO OK");
