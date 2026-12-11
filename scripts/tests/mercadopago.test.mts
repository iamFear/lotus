import assert from "node:assert/strict";
import { test } from "node:test";
import { autoRecurring, bogotaIso, clampReason, createMercadoPagoProvider, paymentSettlement, sumCharges, webhookUrlFromSite } from "../../src/lib/payments/mercadopago.ts";
import { getPaymentProvider, providerManagesSchedule } from "../../src/lib/payments/index.ts";
import { mockProvider } from "../../src/lib/payments/mock.ts";
import type { StartSubscriptionInput } from "../../src/lib/payments/provider.ts";
import {
  buildExternalReference, gatewayKeyFor, isUuid, isWellFormedCardToken, manageTokenFor, parseExternalReference, subscriptionIdFor,
} from "../../src/lib/checkout/attempt.ts";
import { hashManageToken, isWellFormedToken } from "../../src/lib/payments/tokens.ts";
import { parseCardCheckout } from "../../src/lib/checkout/payer.ts";

// ---------- fetch simulado: ninguna prueba llama a la API real ----------
interface Call { method: string; url: string; headers: Record<string, string>; body: unknown }
type Reply = { status: number; json?: unknown } | Error;

function fakeFetch(replies: Reply[]) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({
      method: init.method ?? "GET", url, headers: init.headers as Record<string, string>,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const r = replies.shift();
    if (!r) throw new Error("respuesta no prevista en la prueba");
    if (r instanceof Error) throw r;
    return { status: r.status, json: async () => r.json } as Response;
  }) as unknown as typeof fetch;
  return { f, calls };
}

// Valor inventado solo para estas pruebas (no es una credencial).
const FAKE_SECRET = "valor-ficticio-solo-pruebas";
const EXT = "lotus:11111111-1111-4111-8111-111111111111:22222222-2222-4222-8222-222222222222:33333333-3333-4333-8333-333333333333";
const START = new Date("2026-12-09T15:30:00.000Z"); // 10:30 en Bogotá
const input = (over: Partial<StartSubscriptionInput> = {}): StartSubscriptionInput => ({
  idempotencyKey: "lotus-sub-abc", amountCop: 50_000, frequency: "mensual", installments: null,
  payer: { name: "Ana Pérez", email: "test_user_1@testuser.com", phone: null },
  cardToken: "tok_0123456789abcdef", externalReference: EXT, reason: "Plan mensual", startDate: START, ...over,
});
const make = (replies: Reply[], extra: Parameters<typeof createMercadoPagoProvider>[0] = {}) => {
  const { f, calls } = fakeFetch(replies);
  const provider = createMercadoPagoProvider({
    accessToken: () => FAKE_SECRET, sandbox: () => true, fetch: f, sleep: async () => {}, now: () => START,
    backUrl: () => "https://lotus.example/", notificationUrl: () => undefined, ...extra,
  });
  return { provider, calls };
};
const created = (over: Record<string, unknown> = {}) => ({
  status: 201,
  json: { id: "pre_1", status: "authorized", summarized: { quotas: 4, charged_quantity: 1 }, ...over },
});
// /authorized_payments todavía sin la cuota: el adaptador cae a la búsqueda por referencia.
const apEmpty = { status: 200, json: { results: [] } };
const payment = (over: Record<string, unknown> = {}) => ({
  status: 200,
  json: {
    results: [{
      id: 987, status: "approved", status_detail: "accredited",
      charges_details: [
        { name: "mercadopago_fee", type: "fee", amounts: { original: 2_910, refunded: 0 }, accounts: { from: "collector" } },
        { name: "tax_withholding-fuente", type: "tax", amounts: { original: 400, refunded: 0 }, accounts: { from: "collector" } },
        { name: "tax_withholding-ica_bogota", type: "tax", amounts: { original: 100, refunded: 0 }, accounts: { from: "collector" } },
        { name: "financing_fee", type: "fee", amounts: { original: 999, refunded: 0 }, accounts: { from: "payer" } },
      ],
      ...over,
    }],
  },
});

// ---------- cuerpo de /preapproval ----------
test("POST /preapproval: cuerpo y cabeceras exactos (sin fin, mensual)", async () => {
  const { provider, calls } = make([created(), payment()]);
  await provider.startSubscription(input());
  const c = calls[0];
  assert.equal(c.method, "POST");
  assert.equal(c.url, "https://api.mercadopago.com/preapproval");
  assert.equal(c.headers.Authorization, `Bearer ${FAKE_SECRET}`);
  assert.equal(c.headers["Content-Type"], "application/json");
  assert.equal(c.headers["X-Idempotency-Key"], "lotus-sub-abc");
  assert.deepEqual(c.body, {
    reason: "Plan mensual",
    external_reference: EXT,
    payer_email: "test_user_1@testuser.com",
    back_url: "https://lotus.example/",
    card_token_id: "tok_0123456789abcdef",
    status: "authorized",
    auto_recurring: {
      frequency: 1, frequency_type: "months", start_date: "2026-12-09T10:31:00.000-05:00", // ahora + 60 s: MP rechaza fechas pasadas
      transaction_amount: 50_000, currency_id: "COP",
    },
  });
  assert.ok(!("end_date" in (c.body as { auto_recurring: object }).auto_recurring), "abierto: sin end_date");
  assert.ok(!JSON.stringify(c.body).includes(FAKE_SECRET), "el token de acceso no va en el cuerpo");
});

test("reason: máximo 60 caracteres", () => {
  assert.equal(clampReason("x".repeat(80)).length, 60);
  assert.equal(clampReason("  Plan   con   espacios  "), "Plan con espacios");
  assert.equal(clampReason(undefined), "Suscripción Lotus");
  const emoji = clampReason("a".repeat(59) + "😀😀"); // no parte un par sustituto
  assert.ok(emoji.length <= 60 && !/[\ud800-\udbff]$/.test(emoji));
});

test("frecuencias Lotus → Mercado Pago", () => {
  const f = (frequency: string) => autoRecurring({ amountCop: 5_000, frequency, installments: null, start: START });
  const pick = (a: Record<string, unknown>) => [a.frequency, a.frequency_type];
  assert.deepEqual(pick(f("semanal")), [7, "days"]);
  assert.deepEqual(pick(f("quincenal")), [15, "days"]);
  assert.deepEqual(pick(f("mensual")), [1, "months"]);
  assert.deepEqual(pick(f("bimestral")), [2, "months"]);
  assert.deepEqual(pick(f("trimestral")), [3, "months"]);
  assert.deepEqual(pick(f("semestral")), [6, "months"]);
  assert.deepEqual(pick(f("anual")), [12, "months"]);
  assert.throws(() => f("diaria"));
  assert.throws(() => autoRecurring({ amountCop: 1.5, frequency: "mensual", installments: null, start: START }), RangeError);
});

test("end_date para N cuotas: inicio + (N−1) períodos + 1 día", () => {
  const a = autoRecurring({ amountCop: 5_000, frequency: "mensual", installments: 4, start: START });
  assert.equal(a.end_date, "2027-03-10T10:30:00.000-05:00"); // 9 mar (cuota 4) + 1 día
  const w = autoRecurring({ amountCop: 5_000, frequency: "semanal", installments: 3, start: START });
  assert.equal(w.end_date, "2026-12-24T10:30:00.000-05:00"); // 9 dic + 14 d + 1 d
  const one = autoRecurring({ amountCop: 5_000, frequency: "anual", installments: 1, start: START });
  assert.equal(one.end_date, "2026-12-10T10:30:00.000-05:00"); // 1 cuota: solo el margen de 1 día
  const eom = autoRecurring({ amountCop: 5_000, frequency: "mensual", installments: 2, start: new Date("2027-01-31T15:00:00.000Z") });
  assert.equal(eom.end_date, "2027-03-01T10:00:00.000-05:00"); // 28 feb (cuota 2) + 1 día
  assert.equal(bogotaIso(new Date("2026-01-01T04:00:00.000Z")), "2025-12-31T23:00:00.000-05:00");
});

test("el cuerpo con N cuotas lleva end_date y el monto entero en COP", async () => {
  const { provider, calls } = make([created(), payment()]);
  await provider.startSubscription(input({ installments: 4, frequency: "trimestral", amountCop: 120_000 }));
  const ar = (calls[0].body as { auto_recurring: Record<string, unknown> }).auto_recurring;
  assert.equal(ar.transaction_amount, 120_000);
  assert.equal(ar.currency_id, "COP");
  assert.equal(ar.end_date, "2027-09-10T10:31:00.000-05:00"); // cuota 4 = 9 sep 2027 (+9 meses) + 1 día
});

// ---------- resultados ----------
test("aprobado: id del pago y comisión/retenciones reales de charges_details (solo las del cobrador)", async () => {
  const { provider, calls } = make([created(), apEmpty, payment()]);
  const r = await provider.startSubscription(input());
  assert.deepEqual(r, { status: "approved", providerRef: "pre_1", chargeRef: "987", feeCop: 2_910, withholdingCop: 500 });
  const ap = new URL(calls[1].url);
  assert.equal(ap.pathname, "/authorized_payments/search");
  assert.equal(ap.searchParams.get("preapproval_id"), "pre_1");
  const q = new URL(calls[2].url);
  assert.equal(calls[2].method, "GET");
  assert.equal(q.pathname, "/v1/payments/search");
  assert.equal(q.searchParams.get("external_reference"), EXT);
  assert.equal(q.searchParams.get("sort"), "date_created");
  assert.equal(q.searchParams.get("criteria"), "desc");
});

test("aprobado sin charges_details: no inventa cifras (el servicio usa su estimación)", async () => {
  const { provider } = make([created(), apEmpty, { status: 200, json: { results: [{ id: 5, status: "approved" }] } }]);
  assert.deepEqual(await provider.startSubscription(input()), { status: "approved", providerRef: "pre_1", chargeRef: "5" });
  assert.equal(sumCharges({ charges_details: [] }), null);
});

test("MP-05: el primer pago trae neto informado y fecha de disponibilidad si vienen coherentes", async () => {
  const withSettlement = payment({ money_release_date: "2026-12-23T10:00:00.000-05:00", transaction_details: { net_received_amount: 46_590 } });
  const { provider } = make([created(), apEmpty, withSettlement]);
  assert.deepEqual(await provider.startSubscription(input()), {
    status: "approved", providerRef: "pre_1", chargeRef: "987", feeCop: 2_910, withholdingCop: 500,
    mpNetCop: 46_590, releaseAt: "2026-12-23T15:00:00.000Z",
  });
});

test("MP-05: paymentSettlement nunca inventa ni lanza (neto fuera de rango, fecha inválida, campos ausentes)", () => {
  assert.deepEqual(paymentSettlement({}, 50_000), { mpNetCop: null, releaseAt: null });
  assert.deepEqual(paymentSettlement({ transaction_details: { net_received_amount: 50_001 }, money_release_date: "x" }, 50_000), { mpNetCop: null, releaseAt: null });
  assert.deepEqual(paymentSettlement({ transaction_details: { net_received_amount: -1 } }, 50_000), { mpNetCop: null, releaseAt: null });
  assert.deepEqual(paymentSettlement({ transaction_details: { net_received_amount: 0 }, money_release_date: null }, 50_000), { mpNetCop: 0, releaseAt: null });
  assert.deepEqual(paymentSettlement({ transaction_details: { net_received_amount: 46_590.4 } }, 50_000).mpNetCop, 46_590, "redondea al peso");
});

test("pending cuando el primer pago no aparece tras reintentar (nunca lanza: la suscripción ya existe)", async () => {
  const empty = { status: 200, json: { results: [] } };
  const { provider, calls } = make([created(), empty, empty, { status: 500 }, empty, new Error("red")], { paymentLookupAttempts: 3 });
  assert.deepEqual(await provider.startSubscription(input()), { status: "pending", providerRef: "pre_1" });
  assert.equal(calls.length, 6, "1 alta + 3 intentos (cuota autorizada, búsqueda; un error corta el intento)");
});

test("pending cuando el pago está en proceso o la suscripción aún no cobró", async () => {
  const a = make([created(), apEmpty, payment({ status: "in_process" })]);
  assert.deepEqual(await a.provider.startSubscription(input()), { status: "pending", providerRef: "pre_1" });
  const b = make([created({ summarized: { charged_quantity: 0 } })]);
  assert.deepEqual(await b.provider.startSubscription(input()), { status: "pending", providerRef: "pre_1" });
  assert.equal(b.calls.length, 1, "sin cuota cobrada no se busca el pago");
});

test("primer pago rechazado tras autorizar: se rechaza y se detiene la suscripción", async () => {
  const { provider, calls } = make([created(), apEmpty, payment({ status: "rejected" }), { status: 200, json: { status: "cancelled" } }]);
  const r = await provider.startSubscription(input());
  assert.equal(r.status, "rejected");
  assert.equal(calls[3].method, "PUT");
  assert.deepEqual(calls[3].body, { status: "cancelled" });
});

test("la cuota autorizada trae el id del pago: se lee el pago directo (aparece antes que en la búsqueda)", async () => {
  const single = payment().json.results[0];
  const { provider, calls } = make([
    created(),
    { status: 200, json: { results: [{ status: "processed", payment: { id: 987, status: "approved" } }] } },
    { status: 200, json: single },
  ]);
  assert.deepEqual(await provider.startSubscription(input()), { status: "approved", providerRef: "pre_1", chargeRef: "987", feeCop: 2_910, withholdingCop: 500 });
  assert.equal(new URL(calls[2].url).pathname, "/v1/payments/987");
  assert.equal(calls.length, 3);
});

test("cancelar una suscripción ya cancelada es idempotente (MP responde 400 al repetir)", async () => {
  const { provider } = make([{ status: 400, json: { message: "cannot modify" } }, { status: 200, json: { id: "pre_1", status: "cancelled" } }]);
  await provider.cancelSubscription("pre_1");
  const other = make([{ status: 400, json: {} }, { status: 200, json: { id: "pre_1", status: "authorized" } }]);
  await assert.rejects(other.provider.cancelSubscription("pre_1"));
});

test("CC_VAL_433 (tarjeta rechazada al validar) es un rechazo, no una excepción", async () => {
  const { provider } = make([{ status: 400, json: { message: "CC_VAL_433 Credit card validation has failed", status: 400 } }]);
  const r = await provider.startSubscription(input());
  assert.equal(r.status, "rejected");
  assert.match((r as { reason: string }).reason, /tarjeta fue rechazada/);
});

test("monto menor al mínimo → rechazo con mensaje", async () => {
  const { provider } = make([{ status: 400, json: { message: "Cannot pay an amount lower than $ 1600.00", status: 400 } }]);
  const r = await provider.startSubscription(input({ amountCop: 1_000 }));
  assert.equal(r.status, "rejected");
  assert.match((r as { reason: string }).reason, /mínimo.*\$1\.600/);
});

test("correo no válido en sandbox → rechazo claro (comprador de prueba)", async () => {
  for (const message of ["Both payer and collector must be real or test users", "Payer is associated with a different site"]) {
    const { provider } = make([{ status: 400, json: { message } }]);
    const r = await provider.startSubscription(input());
    assert.equal(r.status, "rejected");
    assert.match((r as { reason: string }).reason, /correo del comprador de prueba/);
  }
  const prod = make([{ status: 400, json: { message: "Payer is associated with a different site" } }], { sandbox: () => false });
  assert.doesNotMatch(((await prod.provider.startSubscription(input())) as { reason: string }).reason, /comprador de prueba/);
});

test("401, 5xx, red y 400 desconocido → excepción (fallo técnico)", async () => {
  const replies: Reply[] = [
    { status: 401, json: { message: "invalid token" } }, { status: 500 }, { status: 503 }, new Error("ECONNRESET"),
    { status: 400, json: { message: "reason has more than 60 characters" } },
  ];
  for (const reply of replies) {
    const { provider } = make([reply]);
    await assert.rejects(provider.startSubscription(input()));
  }
  const noToken = make([], { accessToken: () => undefined });
  await assert.rejects(noToken.provider.startSubscription(input()), /MP_ACCESS_TOKEN/);
  const noCard = make([]);
  await assert.rejects(noCard.provider.startSubscription(input({ cardToken: undefined })), /token de la tarjeta/);
});

test("el mensaje de error no filtra el token de acceso ni la respuesta", async () => {
  const { provider } = make([{ status: 500, json: { message: "boom", payer: { email: "x@y.co" } } }]);
  await assert.rejects(provider.startSubscription(input()), (e: Error) => !e.message.includes(FAKE_SECRET) && !e.message.includes("x@y.co") && /HTTP 500/.test(e.message));
});

// ---------- cancelar y contrato ----------
test("cancelar: PUT /preapproval/{id} con status cancelled; falla si Mercado Pago no confirma", async () => {
  const ok = make([{ status: 200, json: { status: "cancelled" } }]);
  await ok.provider.cancelSubscription("pre/1 x");
  assert.equal(ok.calls[0].method, "PUT");
  assert.equal(ok.calls[0].url, "https://api.mercadopago.com/preapproval/pre%2F1%20x");
  assert.deepEqual(ok.calls[0].body, { status: "cancelled" });
  const failures: Reply[] = [{ status: 500 }, { status: 401 }, new Error("timeout")];
  for (const reply of failures) {
    await assert.rejects(make([reply]).provider.cancelSubscription("pre_1"));
  }
});

test("contrato: managesSchedule, sandbox por MP_SANDBOX, sin simulación y sin cobrar cuotas", async () => {
  const { provider } = make([]);
  assert.equal(provider.id, "mercadopago");
  assert.equal(provider.managesSchedule, true);
  assert.equal(provider.supportsSimulation, false);
  assert.equal(provider.sandbox, true);
  assert.equal(make([], { sandbox: () => false }).provider.sandbox, false);
  await assert.rejects(provider.chargeInstallment({ providerRef: "x", installmentNo: 2, amountCop: 5_000, idempotencyKey: "k" }), /No aplica/);
  assert.equal(mockProvider.managesSchedule, false);
  assert.equal(getPaymentProvider("mercadopago").id, "mercadopago");
  assert.equal(providerManagesSchedule("mercadopago"), true);
  assert.equal(providerManagesSchedule("mock"), false);
  assert.equal(providerManagesSchedule("desconocido"), true, "un proveedor desconocido no se cobra a ciegas");
});

test("MP_SANDBOX: verdadero por defecto, solo «false» lo apaga", () => {
  const prev = process.env.MP_SANDBOX;
  try {
    const p = createMercadoPagoProvider();
    delete process.env.MP_SANDBOX; assert.equal(p.sandbox, true);
    process.env.MP_SANDBOX = "true"; assert.equal(p.sandbox, true);
    process.env.MP_SANDBOX = "FALSE"; assert.equal(p.sandbox, false);
  } finally {
    if (prev === undefined) delete process.env.MP_SANDBOX; else process.env.MP_SANDBOX = prev;
  }
});

// ---------- idempotencia, referencia externa y payload del Brick ----------
test("el mismo intento reproduce suscripción, clave de pasarela y token; otro intento o link, no", () => {
  const k = "9f0c2f6e-0b1a-4c52-9a55-1b2c3d4e5f60";
  const link = "22222222-2222-4222-8222-222222222222";
  const id = subscriptionIdFor(k, link);
  assert.ok(isUuid(id));
  assert.equal(subscriptionIdFor(k, link), id);
  assert.equal(subscriptionIdFor(k.toUpperCase(), link), id);
  assert.notEqual(subscriptionIdFor("9f0c2f6e-0b1a-4c52-9a55-1b2c3d4e5f61", link), id);
  assert.notEqual(subscriptionIdFor(k, "33333333-3333-4333-8333-333333333333"), id);
  assert.equal(gatewayKeyFor(id), `lotus-sub-${id}`);
  const token = manageTokenFor("secreto-del-servidor", id);
  assert.ok(isWellFormedToken(token), "cumple el formato de /s/<token>");
  assert.equal(manageTokenFor("secreto-del-servidor", id), token);
  assert.notEqual(manageTokenFor("otro-secreto", id), token);
  assert.match(hashManageToken(token), /^[0-9a-f]{64}$/);
});

test("external_reference: lotus:<comercio>:<link>:<suscripción>, ida y vuelta", () => {
  const [m, l, s] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  assert.equal(buildExternalReference(m, l, s), EXT);
  assert.deepEqual(parseExternalReference(EXT), { merchantId: m, linkId: l, subscriptionId: s });
  assert.equal(parseExternalReference("lotus:x:y:z"), null);
  assert.equal(parseExternalReference("otro:" + EXT.slice(6)), null);
  assert.ok(EXT.length <= 256);
});

test("token de tarjeta: solo formato razonable", () => {
  assert.equal(isWellFormedCardToken("0123456789abcdef0123456789abcdef"), true);
  for (const bad of ["", "corto", "con espacios en el token!!", 123, null, "x".repeat(200)]) assert.equal(isWellFormedCardToken(bad), false);
});

test("parseCardCheckout: mismas reglas del formulario clásico y solo lleva token e intento", () => {
  const ok = parseCardCheckout({ name: "Ana Pérez", email: " Ana@Correo.co ", phone: "300 123 4567", terms: true, cardToken: "tok", attemptKey: "k" });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.value.payer.email, "ana@correo.co");
    assert.equal(ok.value.payer.phone, "+573001234567");
    assert.equal(ok.value.cardToken, "tok");
    assert.equal(ok.value.attemptKey, "k");
  }
  const bad = parseCardCheckout({ name: "", email: "no", phone: "123", terms: false });
  assert.ok(!bad.ok);
  if (!bad.ok) assert.deepEqual(Object.keys(bad.errors).sort(), ["email", "name", "phone", "terms"]);
});

test("notification_url por suscripción: https, sin barra doble; se omite si falta o no es https", async () => {
  assert.equal(webhookUrlFromSite("https://lotus.example/"), "https://lotus.example/api/webhooks/mercadopago");
  assert.equal(webhookUrlFromSite(" https://lotus.example "), "https://lotus.example/api/webhooks/mercadopago");
  assert.equal(webhookUrlFromSite("http://lotus.example"), undefined);
  assert.equal(webhookUrlFromSite(undefined), undefined);
  assert.equal(webhookUrlFromSite(""), undefined);

  const withUrl = make([created()], { notificationUrl: () => webhookUrlFromSite("https://lotus.example/") });
  await withUrl.provider.startSubscription(input());
  assert.equal((withUrl.calls[0].body as { notification_url?: string }).notification_url, "https://lotus.example/api/webhooks/mercadopago");

  const without = make([created()], { notificationUrl: () => webhookUrlFromSite("http://lotus.example") });
  await without.provider.startSubscription(input());
  assert.ok(!("notification_url" in (without.calls[0].body as object)));
});
