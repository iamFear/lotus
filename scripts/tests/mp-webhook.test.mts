import assert from "node:assert/strict";
import { test } from "node:test";
import { buildManifest, computeSignature, normalizeDataId, verifyMercadoPagoSignature } from "../../src/lib/payments/mp-signature.ts";
import {
  chargeFigures, processEvent, receiveWebhook, reconcile,
  type Deps, type EventRow, type EventStore, type Outcome, type SubscriptionRow, type SyncState,
} from "../../src/lib/payments/mp-events.ts";
import { MpHttpError, createMercadoPagoReader } from "../../src/lib/payments/mercadopago.ts";
import type { MercadoPagoReader, MpAuthorizedPayment, MpPaymentDetail, MpPreapproval } from "../../src/lib/payments/mercadopago.ts";
import { buildExternalReference } from "../../src/lib/checkout/attempt.ts";

// Valor inventado solo para estas pruebas (no es una credencial).
const SECRET = "secreto-ficticio-solo-pruebas";
const NOW = new Date("2026-12-09T15:00:00.000Z");
const MERCHANT = "11111111-1111-4111-8111-111111111111";
const LINK = "22222222-2222-4222-8222-222222222222";
const SUB = "33333333-3333-4333-8333-333333333333";
const EXT = buildExternalReference(MERCHANT, LINK, SUB);
const PRE = "pre_abc123";

// ---------- almacén en memoria con las mismas garantías que la base ----------
interface StoredEvent extends EventRow { eventKey: string; reason?: string; subscriptionId?: string | null }
function makeStore(subs: Partial<SubscriptionRow>[] = [{}]) {
  const events: StoredEvent[] = [];
  const subscriptions = new Map<string, SubscriptionRow>();
  for (const s of subs) {
    const row: SubscriptionRow = {
      id: SUB, user_id: MERCHANT, link_id: LINK, status: "activa", amount_cop: 50_000, frequency: "mensual", installments: null,
      charges_paid: 0, started_at: "2026-12-01T00:00:00.000Z", provider: "mercadopago", provider_ref: PRE, ...s,
    };
    subscriptions.set(row.id, row);
  }
  const charges: { ref: string; status: string; sub: string; fee: number; wh: number; paidAt: string | null }[] = [];
  const transactions: string[] = [];
  const details: { providerRef: string; mpNetCop: number | null; releaseAt: string | null; sandbox: boolean }[] = [];
  const states: SyncState[] = [];
  const touched: string[] = [];
  const tick = () => Promise.resolve(); // cede el turno: simula la concurrencia entre solicitudes

  const store: EventStore = {
    async receive(e) {
      touched.push("receive"); await tick();
      const found = events.find((x) => x.eventKey === e.eventKey);
      if (found) return { id: found.id, isNew: false, status: found.status };
      const row: StoredEvent = {
        id: `ev${events.length + 1}`, eventKey: e.eventKey, topic: e.topic, resource_id: e.resourceId,
        status: "recibido", attempts: 0, received_at: NOW.toISOString(),
      };
      events.push(row);
      return { id: row.id, isNew: true, status: "recibido" };
    },
    async claim(id) {
      await tick();
      const ev = events.find((x) => x.id === id);
      if (!ev || !(ev.status === "recibido" || ev.status === "error")) return null;
      ev.status = "procesando"; ev.attempts++;
      return { ...ev };
    },
    async finish(id, o: Outcome) {
      const ev = events.find((x) => x.id === id)!;
      ev.status = o.status; ev.reason = o.reason; ev.subscriptionId = o.subscriptionId;
    },
    async listRetryable() { return events.filter((e) => e.status === "error" && e.attempts < 8).map((e) => e.id); },
    async subscriptionById(id) { await tick(); return subscriptions.get(id) ?? null; },
    async liveSubscriptions() {
      return [...subscriptions.values()].filter((s) => (s.status === "activa" || s.status === "pendiente") && s.provider_ref);
    },
    async knownChargeRefs(id) { return new Set(charges.filter((c) => c.sub === id).map((c) => c.ref)); },
    async recordCharge(a) {
      await tick();
      const sub = subscriptions.get(a.subscriptionId)!;
      const existing = charges.find((c) => c.ref === a.providerRef);
      if (existing) return { chargeId: existing.ref, created: false };
      if (sub.status !== "activa" && sub.status !== "pendiente") throw new Error("subscription_not_chargeable");
      charges.push({ ref: a.providerRef, status: a.status, sub: sub.id, fee: a.feeCop, wh: a.withholdingCop, paidAt: a.paidAt });
      if (a.status === "aprobada") { sub.charges_paid++; transactions.push(a.providerRef); }
      return { chargeId: a.providerRef, created: true };
    },
    async setChargeDetails(a) { details.push(a); },
    async syncState(id, state) {
      await tick();
      states.push(state);
      const sub = subscriptions.get(id)!;
      if (sub.status !== "activa" && sub.status !== "pendiente") return false;
      if (state === "authorized" && sub.status === "pendiente") { sub.status = "activa"; return true; }
      if (state === "cancelled") { sub.status = "cancelada"; return true; }
      return false;
    },
  };
  return { store, events, subscriptions, charges, transactions, states, touched, details };
}

// ---------- lector de Mercado Pago simulado ----------
const approved = (over: Partial<MpPaymentDetail> = {}): MpPaymentDetail => ({
  id: 987, status: "approved", transaction_amount: 50_000, currency_id: "COP", external_reference: EXT,
  date_approved: "2026-12-09T14:59:00.000-05:00",
  charges_details: [
    { type: "fee", amounts: { original: 2_912 }, accounts: { from: "collector" } },
    { type: "tax", amounts: { original: 957 }, accounts: { from: "collector" } },
  ],
  ...over,
});
function makeReader(init: { payments?: Record<string, MpPaymentDetail | null | Error | (() => MpPaymentDetail | null | Error)>; pre?: MpPreapproval | Error | null; aps?: Record<string, MpAuthorizedPayment>; list?: MpAuthorizedPayment[] } = {}) {
  const payments = init.payments ?? { "987": approved() };
  const calls: string[] = [];
  const reader: MercadoPagoReader = {
    async getPayment(id) {
      calls.push(`payment:${id}`);
      let v = payments[id] ?? null;
      if (typeof v === "function") v = v();
      if (v instanceof Error) throw v;
      return v;
    },
    async getPreapproval() { if (init.pre instanceof Error) throw init.pre; return init.pre ?? null; },
    async getAuthorizedPayment(id) { return init.aps?.[id] ?? null; },
    async listAuthorizedPayments() { return init.list ?? []; },
  };
  return { reader, calls, payments };
}

// ---------- solicitudes firmadas ----------
function signedRequest(opts: { dataId?: string; type?: string; notificationId?: string; requestId?: string | null; ts?: number; secret?: string; action?: string; tamper?: boolean } = {}) {
  const dataId = opts.dataId ?? "987";
  const requestId = opts.requestId === undefined ? "req-1" : opts.requestId;
  const ts = String(opts.ts ?? NOW.getTime());
  const manifest = buildManifest({ dataId, requestId, ts });
  const v1 = computeSignature(opts.secret ?? SECRET, manifest);
  const body = JSON.stringify({ id: opts.notificationId ?? "n-1", type: opts.type ?? "payment", action: opts.action ?? "payment.updated", data: { id: dataId } });
  const headers: Record<string, string> = { "x-signature": `ts=${ts},v1=${opts.tamper ? v1.replace(/.$/, (c) => (c === "0" ? "1" : "0")) : v1}` };
  if (requestId) headers["x-request-id"] = requestId;
  return { rawBody: body, searchParams: new URLSearchParams({ "data.id": dataId, type: opts.type ?? "payment" }), header: (n: string) => headers[n.toLowerCase()] ?? null };
}
const deps = (s: ReturnType<typeof makeStore>, r: ReturnType<typeof makeReader>, extra: Partial<Deps> = {}): Deps & { secret: string; log: () => void } =>
  ({ store: s.store, reader: r.reader, now: () => NOW, secret: SECRET, log: () => {}, ...extra });
async function deliver(req: ReturnType<typeof signedRequest>, d: ReturnType<typeof deps>) {
  const res = await receiveWebhook(req, d);
  await res.work?.();
  return res;
}

// ================= firma =================
test("firma: válida, falsa, vieja, futura, sin secreto y sin cabecera", () => {
  const base = { secret: SECRET, requestId: "req-1", dataId: "987", now: NOW };
  const sig = (ts: number, secret = SECRET) => `ts=${ts},v1=${computeSignature(secret, buildManifest({ dataId: "987", requestId: "req-1", ts: String(ts) }))}`;
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(NOW.getTime()) }), { ok: true });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(Math.floor(NOW.getTime() / 1000)) }), { ok: true }, "ts en segundos");
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(NOW.getTime(), "otro-secreto") }), { ok: false, reason: "firma_invalida" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(NOW.getTime() - 11 * 60_000) }), { ok: false, reason: "fuera_de_ventana" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(NOW.getTime() + 11 * 60_000) }), { ok: false, reason: "fuera_de_ventana" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: sig(NOW.getTime() - 5 * 60_000) }), { ok: true });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, secret: undefined, signature: sig(NOW.getTime()) }), { ok: false, reason: "sin_secreto" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: null }), { ok: false, reason: "sin_firma" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: "basura" }), { ok: false, reason: "firma_mal_formada" });
  assert.deepEqual(verifyMercadoPagoSignature({ ...base, signature: `ts=${NOW.getTime()},v1=abc` }), { ok: false, reason: "firma_mal_formada" });
  // Otro data.id o request-id no valida la misma firma.
  assert.equal(verifyMercadoPagoSignature({ ...base, dataId: "988", signature: sig(NOW.getTime()) }).ok, false);
  assert.equal(verifyMercadoPagoSignature({ ...base, requestId: "req-2", signature: sig(NOW.getTime()) }).ok, false);
});

test("firma: manifiesto exacto y data.id alfanumérico en minúscula", () => {
  assert.equal(buildManifest({ dataId: "ABC123", requestId: "r1", ts: "1700000000000" }), "id:abc123;request-id:r1;ts:1700000000000;");
  assert.equal(normalizeDataId("ABC123"), "abc123");
  assert.equal(normalizeDataId("Ab-12"), "Ab-12", "con guion no es alfanumérico: se deja igual");
  assert.equal(buildManifest({ dataId: "1", requestId: null, ts: "9" }), "id:1;ts:9;", "una pieza ausente se omite");
});

test("webhook: firma falsa, vieja o sin secreto → 401 sin tocar la base ni a Mercado Pago", async () => {
  for (const [label, req, secret] of [
    ["falsa", signedRequest({ tamper: true }), SECRET],
    ["otro secreto", signedRequest({ secret: "otro" }), SECRET],
    ["vieja", signedRequest({ ts: NOW.getTime() - 30 * 60_000 }), SECRET],
    ["sin secreto configurado", signedRequest(), undefined],
  ] as const) {
    const s = makeStore(); const r = makeReader();
    const res = await receiveWebhook(req, { ...deps(s, r), secret });
    assert.equal(res.status, 401, label);
    assert.equal(res.work, undefined);
    assert.deepEqual(s.touched, [], `${label}: no toca la base`);
    assert.deepEqual(r.calls, [], `${label}: no consulta a Mercado Pago`);
    assert.equal(s.events.length, 0);
  }
});

test("webhook con notification_url por objeto: parámetros extra en la URL no cambian la firma; sin firma sigue 401", async () => {
  const extra = signedRequest();
  const withParams = { ...extra, searchParams: new URLSearchParams({ source_news: "webhooks", "data.id": "987", type: "payment" }) };
  const s1 = makeStore(); const r1 = makeReader();
  assert.equal((await receiveWebhook(withParams, deps(s1, r1))).status, 200);

  const unsigned = { ...extra, header: () => null };
  const s2 = makeStore(); const r2 = makeReader();
  const res = await receiveWebhook(unsigned, deps(s2, r2));
  assert.equal(res.status, 401);
  assert.deepEqual(s2.touched, []);
  assert.deepEqual(r2.calls, []);
});

// ================= límite de intentos (B-27 b) =================
test("límite: con firma válida pero excedido responde 429 con Retry-After y no guarda ni consulta nada", async () => {
  const s = makeStore(); const r = makeReader();
  const res = await receiveWebhook(signedRequest(), { ...deps(s, r), limiter: async () => ({ allowed: false, retryAfter: 17 }) });
  assert.equal(res.status, 429);
  assert.equal(res.retryAfter, 17);
  assert.equal(res.work, undefined);
  assert.deepEqual(s.touched, []);
  assert.deepEqual(r.calls, []);
});

test("límite: dentro del tope, o con el contador roto (falla abierta), el aviso firmado se procesa normal", async () => {
  for (const limiter of [async () => ({ allowed: true, retryAfter: 0 }), async (): Promise<{ allowed: boolean; retryAfter: number }> => { throw new Error("base caída"); }]) {
    const s = makeStore(); const r = makeReader();
    const res = await receiveWebhook(signedRequest(), { ...deps(s, r), limiter });
    assert.equal(res.status, 200);
    assert.equal(s.events.length, 1);
  }
});

// ================= recepción y procesamiento =================
test("webhook válido: 200 enseguida, se guarda crudo y after() registra UNA cuota con las cifras reales", async () => {
  const s = makeStore(); const r = makeReader();
  const res = await receiveWebhook(signedRequest(), deps(s, r));
  assert.equal(res.status, 200);
  assert.ok(res.work, "el procesamiento queda para después de responder");
  assert.equal(s.events.length, 1);
  assert.equal(s.events[0].status, "recibido");
  assert.deepEqual(r.calls, [], "responder no espera a Mercado Pago");
  await res.work!();
  assert.equal(s.events[0].status, "procesado");
  assert.equal(s.charges.length, 1);
  assert.deepEqual({ fee: s.charges[0].fee, wh: s.charges[0].wh }, { fee: 2_912, wh: 957 });
  assert.equal(s.charges[0].paidAt, "2026-12-09T14:59:00.000-05:00");
  assert.equal(s.transactions.length, 1);
});

test("aviso repetido (misma notificación): una sola cuota y un solo movimiento", async () => {
  const s = makeStore(); const r = makeReader();
  const d = deps(s, r);
  const first = await deliver(signedRequest(), d);
  const again = await receiveWebhook(signedRequest(), d);
  assert.equal(first.status, 200);
  assert.equal(again.status, 200);
  assert.equal(again.work, undefined, "el repetido no se vuelve a procesar");
  assert.equal(s.events.length, 1);
  assert.equal(s.charges.length, 1);
  assert.equal(s.transactions.length, 1);
  // Aunque alguien reprocese el mismo evento, el reclamo atómico lo impide.
  assert.equal(await processEvent(s.events[0].id, d), null);
});

test("dos avisos en paralelo (idénticos y distintos) producen una sola cuota", async () => {
  const s = makeStore(); const r = makeReader();
  const d = deps(s, r);
  await Promise.all([
    deliver(signedRequest(), d), deliver(signedRequest(), d),                        // idénticos
    deliver(signedRequest({ notificationId: "n-2", action: "payment.created" }), d),  // otro aviso del mismo pago
    deliver(signedRequest({ notificationId: "n-3", requestId: "req-9" }), d),
  ]);
  assert.equal(s.charges.length, 1);
  assert.equal(s.transactions.length, 1);
  assert.equal(s.subscriptions.get(SUB)!.charges_paid, 1);
  assert.ok(s.events.length >= 3 && s.events.length <= 4);
});

test("fuera de orden: el aviso de la cuota llega antes que el de la suscripción y todo converge", async () => {
  const s = makeStore([{ status: "pendiente", charges_paid: 0 }]);
  const r = makeReader({ pre: { id: PRE, status: "authorized", external_reference: EXT, auto_recurring: { transaction_amount: 50_000, currency_id: "COP" } } });
  const d = deps(s, r);
  await deliver(signedRequest(), d);
  await deliver(signedRequest({ type: "subscription_preapproval", dataId: PRE, notificationId: "n-pre", action: "updated" }), d);
  const sub = s.subscriptions.get(SUB)!;
  assert.equal(sub.status, "activa");
  assert.equal(sub.charges_paid, 1);
  assert.equal(s.charges.length, 1);
});

test("«rechazado» tardío después de «aprobado» no revierte la cuota", async () => {
  const s = makeStore();
  let n = 0;
  const r = makeReader({ payments: { "987": () => (n++ === 0 ? approved() : approved({ status: "rejected" })) } });
  const d = deps(s, r);
  await deliver(signedRequest({ notificationId: "n-1" }), d);
  const second = await deliver(signedRequest({ notificationId: "n-2" }), d);
  assert.equal(second.status, 200);
  assert.equal(s.charges.length, 1);
  assert.equal(s.charges[0].status, "aprobada");
  assert.equal(s.transactions.length, 1);
  assert.equal(s.subscriptions.get(SUB)!.charges_paid, 1);
});

test("un pago rechazado se registra como fallido sin sumar la cuota", async () => {
  const s = makeStore(); const r = makeReader({ payments: { "987": approved({ status: "rejected" }) } });
  await deliver(signedRequest(), deps(s, r));
  assert.equal(s.charges[0].status, "fallida");
  assert.equal(s.transactions.length, 0);
  assert.equal(s.subscriptions.get(SUB)!.charges_paid, 0);
});

test("pago en proceso: no cambia nada y queda registrado", async () => {
  const s = makeStore(); const r = makeReader({ payments: { "987": approved({ status: "in_process" }) } });
  await deliver(signedRequest(), deps(s, r));
  assert.equal(s.charges.length, 0);
  assert.equal(s.events[0].status, "procesado");
  assert.equal(s.events[0].reason, "sin_cambio:in_process");
});

test("monto distinto o moneda distinta: se rechaza, se registra el motivo y no se cobra", async () => {
  for (const [over, reason] of [
    [{ transaction_amount: 49_999 }, "monto_distinto"],
    [{ currency_id: "USD" }, "moneda_distinta"],
  ] as const) {
    const s = makeStore(); const r = makeReader({ payments: { "987": approved(over) } });
    await deliver(signedRequest(), deps(s, r));
    assert.equal(s.events[0].status, "rechazado");
    assert.equal(s.events[0].reason, reason);
    assert.equal(s.charges.length, 0);
    assert.equal(s.transactions.length, 0);
  }
});

test("comercio o referencia desconocida: se rechaza y no se cobra", async () => {
  const otherMerchant = buildExternalReference("99999999-9999-4999-8999-999999999999", LINK, SUB);
  const otherLink = buildExternalReference(MERCHANT, "88888888-8888-4888-8888-888888888888", SUB);
  for (const [ref, reason] of [
    [null, "referencia_desconocida"],
    ["pedido-1234", "referencia_desconocida"],
    [otherMerchant, "referencia_no_coincide"],
    [otherLink, "referencia_no_coincide"],
  ] as const) {
    const s = makeStore(); const r = makeReader({ payments: { "987": approved({ external_reference: ref }) } });
    await deliver(signedRequest(), deps(s, r));
    assert.equal(s.events[0].status, "rechazado", String(ref));
    assert.equal(s.events[0].reason, reason);
    assert.equal(s.charges.length, 0);
  }
});

test("suscripción aún no registrada: error reintentable mientras el aviso es reciente; rechazo después", async () => {
  const s = makeStore([{ id: "44444444-4444-4444-8444-444444444444" }]); // la referencia apunta a otra
  const r = makeReader();
  await deliver(signedRequest(), deps(s, r));
  assert.equal(s.events[0].status, "error");
  assert.equal(s.events[0].reason, "suscripcion_desconocida");
  // Pasada la gracia (el alta no apareció nunca) se rechaza.
  const late = deps(s, r, { now: () => new Date(NOW.getTime() + 20 * 60_000) });
  await processEvent(s.events[0].id, late);
  assert.equal(s.events[0].status, "rechazado");
  assert.equal(s.charges.length, 0);
});

test("Mercado Pago caído al consultar: el aviso queda en error y se reintenta hasta lograrlo", async () => {
  const s = makeStore();
  let up = false;
  const r = makeReader({ payments: { "987": () => (up ? approved() : new MpHttpError(503)) } });
  const d = deps(s, r);
  const res = await deliver(signedRequest(), d);
  assert.equal(res.status, 200, "se responde 200 igual: el aviso ya está guardado");
  assert.equal(s.events[0].status, "error");
  assert.equal(s.events[0].reason, "mp_http_503");
  assert.equal(s.charges.length, 0);
  // Un fallo de red también es reintentable.
  const rNet = makeReader({ payments: { "987": () => new TypeError("fetch failed") } });
  const s2 = makeStore();
  await deliver(signedRequest(), deps(s2, rNet));
  assert.equal(s2.events[0].reason, "mp_inaccesible");
  // Vuelve Mercado Pago: la conciliación reintenta el evento y registra la cuota.
  up = true;
  const summary = await reconcile(d);
  assert.equal(summary.eventsRetried, 1);
  assert.equal(s.events[0].status, "procesado");
  assert.equal(s.charges.length, 1);
  assert.equal(s.transactions.length, 1);
});

test("un aviso repetido sobre un evento en error lo reintenta", async () => {
  const s = makeStore();
  let up = false;
  const r = makeReader({ payments: { "987": () => (up ? approved() : new MpHttpError(500)) } });
  const d = deps(s, r);
  await deliver(signedRequest(), d);
  assert.equal(s.events[0].status, "error");
  up = true;
  await deliver(signedRequest(), d);
  assert.equal(s.events[0].status, "procesado");
  assert.equal(s.charges.length, 1);
});

test("forma del aviso: sin data.id → 400; tema ajeno → 200 ignorado; JSON roto con firma válida → 400", async () => {
  const s = makeStore(); const r = makeReader();
  const d = deps(s, r);
  const ignored = await receiveWebhook(signedRequest({ type: "topic_chargebacks_wh" }), d);
  assert.equal(ignored.status, 200); assert.equal(ignored.work, undefined); assert.equal(s.events.length, 0);
  const broken = signedRequest();
  const res = await receiveWebhook({ ...broken, rawBody: "{no es json" }, d);
  assert.equal(res.status, 400);
  const badId = signedRequest({ dataId: "x y;z" });
  assert.equal((await receiveWebhook(badId, d)).status, 400);
  assert.equal(s.events.length, 0);
});

test("subscription_authorized_payment: resuelve el pago de la cuota y lo aplica una sola vez", async () => {
  const s = makeStore();
  const r = makeReader({ aps: { "ap1": { id: "ap1", preapproval_id: PRE, payment: { id: 987 } } } });
  const d = deps(s, r);
  await deliver(signedRequest({ type: "subscription_authorized_payment", dataId: "ap1", notificationId: "n-ap" }), d);
  await deliver(signedRequest({ notificationId: "n-pay" }), d); // el mismo pago, por el tema payment
  assert.equal(s.charges.length, 1);
  assert.equal(s.transactions.length, 1);
  // Cuota de otra suscripción de Mercado Pago: se rechaza.
  const s2 = makeStore();
  const r2 = makeReader({ aps: { "ap1": { id: "ap1", preapproval_id: "otra_pre", payment: { id: 987 } } } });
  await deliver(signedRequest({ type: "subscription_authorized_payment", dataId: "ap1" }), deps(s2, r2));
  assert.equal(s2.events[0].reason, "suscripcion_no_coincide");
  assert.equal(s2.charges.length, 0);
});

// ================= estado de la suscripción =================
test("subscription_preapproval: cancelada y pausada se reflejan; monto distinto se rechaza", async () => {
  const pre = (status: string, amount = 50_000): MpPreapproval => ({ id: PRE, status, external_reference: EXT, auto_recurring: { transaction_amount: amount, currency_id: "COP" } });
  const run = async (p: MpPreapproval) => {
    const s = makeStore(); const r = makeReader({ pre: p });
    await deliver(signedRequest({ type: "subscription_preapproval", dataId: PRE, action: "updated" }), deps(s, r));
    return s;
  };
  const cancelled = await run(pre("cancelled"));
  assert.equal(cancelled.subscriptions.get(SUB)!.status, "cancelada");
  assert.deepEqual(cancelled.states, ["cancelled"]);
  assert.deepEqual((await run(pre("paused"))).states, ["paused"]);
  assert.deepEqual((await run(pre("finished"))).states, ["finished"]);
  const wrong = await run(pre("authorized", 40_000));
  assert.equal(wrong.events[0].reason, "monto_distinto");
  assert.deepEqual(wrong.states, []);
  const pending = await run(pre("pending"));
  assert.equal(pending.events[0].reason, "sin_cambio:pending");
});

test("un pago aprobado sobre una suscripción ya cancelada se rechaza con motivo (queda para investigar)", async () => {
  const s = makeStore([{ status: "cancelada" }]); const r = makeReader();
  await deliver(signedRequest(), deps(s, r));
  assert.equal(s.events[0].status, "rechazado");
  assert.equal(s.events[0].reason, "suscripcion_no_cobrable");
});

// ================= conciliación =================
test("conciliación: recupera un cobro aprobado cuyo aviso nunca llegó, sin duplicar lo ya registrado", async () => {
  const s = makeStore([{ status: "activa", charges_paid: 1 }]);
  s.charges.push({ ref: "900", status: "aprobada", sub: SUB, fee: 0, wh: 0, paidAt: null }); // ya conocido
  const r = makeReader({
    payments: { "900": approved({ id: 900 }), "987": approved({ id: 987 }) },
    list: [
      { id: "ap2", date_created: "2026-12-09T10:00:00Z", payment: { id: 987 } },
      { id: "ap1", date_created: "2026-11-09T10:00:00Z", payment: { id: 900 } },
      { id: "ap3", date_created: "2026-12-09T11:00:00Z", payment: null },
    ],
    pre: { id: PRE, status: "authorized", external_reference: EXT, auto_recurring: { transaction_amount: 50_000, currency_id: "COP" } },
  });
  const d = deps(s, r);
  const first = await reconcile(d);
  assert.equal(first.chargesRecovered, 1);
  assert.equal(first.subscriptionsChecked, 1);
  assert.equal(s.charges.length, 2);
  assert.equal(s.transactions.length, 1, "el 900 ya existía; solo se agregó el 987");
  assert.deepEqual(r.calls, ["payment:987"], "no se consulta lo ya registrado");
  const second = await reconcile(d);
  assert.equal(second.chargesRecovered, 0);
  assert.equal(s.charges.length, 2);
});

test("conciliación: un fallo en una suscripción no detiene las demás", async () => {
  const s = makeStore([{}, { id: "55555555-5555-4555-8555-555555555555", provider_ref: "pre_otra" }]);
  const r = makeReader({ payments: { "987": new MpHttpError(502) }, list: [{ id: "ap1", payment: { id: 987 } }] });
  const out = await reconcile(deps(s, r));
  assert.equal(out.subscriptionsChecked, 2);
  assert.equal(out.chargesRecovered, 0);
  assert.ok(out.errors >= 1);
});

// ================= lector de Mercado Pago =================
test("lector: usa el token de Lotus, 404 = null y otros fallos lanzan", async () => {
  const calls: { url: string; auth: string }[] = [];
  const replies = [{ status: 200, json: { id: 1 } }, { status: 404 }, { status: 500 }];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: (init.headers as Record<string, string>).Authorization });
    const r = replies.shift()!;
    return { status: r.status, json: async () => r.json } as Response;
  }) as unknown as typeof fetch;
  const reader = createMercadoPagoReader({ accessToken: () => "token-ficticio", fetch: f });
  assert.deepEqual(await reader.getPayment("1"), { id: 1 });
  assert.equal(await reader.getPreapproval("pre x"), null);
  await assert.rejects(reader.getAuthorizedPayment("9"), (e: unknown) => e instanceof MpHttpError && e.status === 500);
  assert.equal(calls[0].url, "https://api.mercadopago.com/v1/payments/1");
  assert.equal(calls[1].url, "https://api.mercadopago.com/preapproval/pre%20x");
  assert.equal(calls[0].auth, "Bearer token-ficticio");
  await assert.rejects(createMercadoPagoReader({ accessToken: () => undefined, fetch: f }).getPayment("1"), /Falta MP_ACCESS_TOKEN/);
});

test("cifras: usa la comisión real si es coherente; si no, la estimación y retención 0", () => {
  assert.deepEqual(chargeFigures(50_000, approved()), { feeCop: 2_912, lotusFeeCop: 0, withholdingCop: 957 });
  // Plan Gratis: la comisión de Lotus (1 %) se suma a la real de Mercado Pago y queda separada.
  assert.deepEqual(chargeFigures(50_000, approved(), "gratis"), { feeCop: 2_912 + 500, lotusFeeCop: 500, withholdingCop: 957 });
  const noDetails = chargeFigures(50_000, approved({ charges_details: [] }));
  assert.equal(noDetails.withholdingCop, 0);
  assert.ok(noDetails.feeCop > 0 && noDetails.feeCop < 50_000);
  const absurd = chargeFigures(1_600, approved({ charges_details: [{ type: "fee", amounts: { original: 5_000 }, accounts: { from: "collector" } }] }));
  assert.equal(absurd.withholdingCop, 0);
});

test("MP-05: el aviso aprobado guarda neto informado, fecha de disponibilidad y marca sandbox; un dato incoherente queda nulo", async () => {
  const s = makeStore();
  const ok = makeReader({ payments: { "987": approved({ money_release_date: "2026-12-23T10:00:00.000-05:00", transaction_details: { net_received_amount: 46_131 } }) } });
  await deliver(signedRequest(), deps(s, ok, { sandbox: () => true }));
  assert.deepEqual(s.details, [{ providerRef: "987", mpNetCop: 46_131, releaseAt: "2026-12-23T15:00:00.000Z", sandbox: true }]);

  const s2 = makeStore();
  const bad = makeReader({ payments: { "987": approved({ money_release_date: "no es fecha", transaction_details: { net_received_amount: 999_999 } }) } });
  await deliver(signedRequest(), deps(s2, bad, { sandbox: () => false }));
  assert.deepEqual(s2.details, [{ providerRef: "987", mpNetCop: null, releaseAt: null, sandbox: false }], "neto mayor al monto y fecha inválida no se guardan");
});

test("MP-05: un fallo al guardar el detalle no deja el aviso en error ni pierde el cobro", async () => {
  const s = makeStore();
  s.store.setChargeDetails = async () => { throw new Error("la función aún no existe"); };
  await deliver(signedRequest(), deps(s, makeReader()));
  assert.equal(s.events[0].status, "procesado");
  assert.equal(s.charges.length, 1);
});

test("MP-05: un pago rechazado no guarda detalle", async () => {
  const s = makeStore();
  await deliver(signedRequest(), deps(s, makeReader({ payments: { "987": approved({ status: "rejected" }) } })));
  assert.deepEqual(s.details, []);
});

test("B-26: la primera cuota aprobada dispara el gancho del correo una sola vez, y su fallo no afecta el cobro", async () => {
  const calls: string[] = [];
  const s = makeStore([{ status: "pendiente", charges_paid: 0 }]); const r = makeReader();
  const d = deps(s, r, { onFirstCharge: async (id) => { calls.push(id); throw new Error("correo caído"); } });
  await deliver(signedRequest(), d);
  assert.deepEqual(calls, [SUB]);
  assert.equal(s.charges.length, 1, "el cobro quedó registrado aunque el gancho lanzó");
  assert.equal(s.subscriptions.get(SUB)!.status, "activa");
  // Aviso repetido: la cuota ya existe, no se vuelve a llamar.
  await deliver(signedRequest({ notificationId: "n-2", action: "payment.created" }), d);
  assert.deepEqual(calls, [SUB]);
});

test("B-26: una cuota posterior (no la primera) no dispara el gancho", async () => {
  const calls: string[] = [];
  const s = makeStore([{ status: "activa", charges_paid: 1 }]); const r = makeReader();
  await deliver(signedRequest(), deps(s, r, { onFirstCharge: async (id) => { calls.push(id); } }));
  assert.equal(s.charges.length, 1);
  assert.deepEqual(calls, []);
});
