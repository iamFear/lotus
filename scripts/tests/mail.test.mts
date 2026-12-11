import assert from "node:assert/strict";
import { test } from "node:test";
import { buildConfirmationEmail, escapeHtml, type ConfirmationData } from "../../src/lib/mail/confirmation.ts";
import { DEFAULT_MAIL_FROM, SANDBOX_SUBJECT_PREFIX, isSandboxCharge, readMailConfig, resolveDestination } from "../../src/lib/mail/destination.ts";
import { RESEND_URL, maskEmail, sendEmail, type EmailMessage } from "../../src/lib/mail/resend.ts";
import {
  idempotencyKeyFor, runConfirmation,
  type ClaimedConfirmation, type ConfirmationPeek, type ConfirmationPorts, type ConfirmationStore,
} from "../../src/lib/mail/confirmation-flow.ts";
import { cop, dayDate, longDate } from "../../src/lib/format.ts";

// Valores inventados solo para estas pruebas (no son credenciales ni correos reales).
const KEY = "re_llave_ficticia_solo_pruebas";
const SUB = "33333333-3333-4333-8333-333333333333";
const URL_MANAGE = "https://lotus.example/s/token_ficticio_de_prueba";

const base: ConfirmationData = {
  payerName: "Ana María Pérez", merchantName: "Hotel Boutique Luna", linkTitle: "Plan Premium", amountCop: 50_000,
  frequency: "mensual", installments: 6, paidAt: "2026-12-05T20:14:00.000Z", nextChargeAt: "2027-01-05T20:14:00.000Z",
  manageUrl: URL_MANAGE,
};

// ---------- armado del correo ----------

test("el correo trae las cifras de la pantalla: comercio, link, monto, frecuencia, cuotas, fechas y enlace", () => {
  const m = buildConfirmationEmail(base);
  assert.equal(m.subject, "Confirmamos tu suscripción a Plan Premium");
  for (const body of [m.html, m.text]) {
    assert.ok(body.includes("Hotel Boutique Luna"));
    assert.ok(body.includes("Plan Premium"));
    assert.ok(body.includes(cop(50_000)), "monto en COP, igual que la pantalla");
    assert.ok(body.includes("cada mes"));
    assert.ok(body.includes("6 cuotas"));
    assert.ok(body.includes(cop(300_000)), "total comprometido");
    assert.ok(body.includes(dayDate("2026-12-05T20:14:00.000Z")), "fecha del cobro en es-CO / Bogotá");
    assert.ok(body.includes(longDate("2027-01-05T20:14:00.000Z")), "próximo cobro");
    assert.ok(body.includes(URL_MANAGE));
  }
  assert.match(m.html, /lang="es-CO"/);
  assert.match(m.html, /href="https:\/\/lotus\.example\/s\/token_ficticio_de_prueba"/);
  assert.match(m.html, /#7c3aed/i, "botón morado");
  assert.ok(m.text.startsWith("Hola, Ana."));
});

test("la fecha se muestra en America/Bogota, no en UTC", () => {
  // 02:30 UTC del 6 dic = 9:30 p. m. del 5 dic en Bogotá.
  const m = buildConfirmationEmail({ ...base, paidAt: "2026-12-06T02:30:00.000Z" });
  assert.ok(m.text.includes(dayDate("2026-12-05T12:00:00.000Z")));
  assert.ok(!m.text.includes(dayDate("2026-12-06T12:00:00.000Z")));
});

test("sin fin: lo dice y no inventa un total", () => {
  const m = buildConfirmationEmail({ ...base, installments: null });
  assert.ok(m.text.includes("Sin fin"));
  assert.ok(m.html.includes("Sin fin"));
  assert.ok(!m.text.includes("Total comprometido"));
});

test("pago único: sin próximo cobro", () => {
  const m = buildConfirmationEmail({ ...base, installments: 1, nextChargeAt: null });
  assert.ok(m.text.includes("1 cuota (pago único)"));
  assert.ok(m.text.includes("No hay más cobros programados"));
});

test("escapa todo valor de usuario en el HTML (nombre, link, comercio, enlace)", () => {
  const evil = `<img src=x onerror=alert(1)> & "comillas" 'simples'`;
  const m = buildConfirmationEmail({
    ...base, payerName: evil, merchantName: evil, linkTitle: evil, manageUrl: `https://lotus.example/s/a"><script>x</script>`,
  });
  assert.ok(!/<img|<script/i.test(m.html), "ninguna etiqueta inyectada llega al HTML");
  assert.ok(m.html.includes("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;comillas&quot; &#39;simples&#39;"));
  assert.equal(escapeHtml(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
});

test("el asunto es una sola línea (sin inyección de cabeceras)", () => {
  const m = buildConfirmationEmail({ ...base, linkTitle: "Plan\r\nBcc: otro@x.co\nPremium" });
  assert.ok(!/[\r\n]/.test(m.subject));
});

test("sin comisiones, retenciones ni datos de tarjeta; los últimos 4 solo si se conocen", () => {
  const m = buildConfirmationEmail(base);
  for (const body of [m.html, m.text]) {
    assert.ok(!/comisi|retenci|Tarjeta|\bIVA\b/i.test(body));
  }
  const withCard = buildConfirmationEmail({ ...base, cardLast4: "4242" });
  assert.ok(withCard.text.includes("terminada en 4242"));
  // Nada que no sean exactamente 4 dígitos entra al correo.
  assert.ok(!buildConfirmationEmail({ ...base, cardLast4: "4111111111111111" }).text.includes("4111"));
  assert.ok(!buildConfirmationEmail({ ...base, cardLast4: null }).text.includes("terminada"));
});

// ---------- cliente de Resend ----------

function fakeFetch(res: Response | Error, seen: { url?: string; init?: RequestInit } = {}): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    seen.url = String(url); seen.init = init;
    if (res instanceof Error) throw res;
    return res;
  }) as typeof fetch;
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const msg: EmailMessage = {
  from: DEFAULT_MAIL_FROM, to: ["ana@correo.co"], subject: "Asunto", html: "<p>Hola</p>", text: "Hola",
  idempotencyKey: idempotencyKeyFor(SUB),
};

test("Resend: URL, cabeceras, cuerpo e idempotencia", async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const r = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(200, { id: "x" }), seen) });
  assert.deepEqual(r, { ok: true });
  assert.equal(seen.url, RESEND_URL);
  assert.equal(RESEND_URL, "https://api.resend.com/emails");
  assert.equal(seen.init?.method, "POST");
  const h = seen.init?.headers as Record<string, string>;
  assert.equal(h.Authorization, `Bearer ${KEY}`);
  assert.equal(h["Idempotency-Key"], `confirmacion-suscripcion/${SUB}`);
  assert.equal(h["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(String(seen.init?.body)), {
    from: DEFAULT_MAIL_FROM, to: ["ana@correo.co"], subject: "Asunto", html: "<p>Hola</p>", text: "Hola",
  });
});

test("Resend: 5xx, 429, red y tiempo agotado son reintentables", async () => {
  for (const status of [500, 502, 503, 429]) {
    const r = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(status, { name: "application_error", message: "x" })) });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.retryable, true, `HTTP ${status}`);
  }
  const net = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(new TypeError("fetch failed")) });
  assert.deepEqual(net, { ok: false, retryable: true, reason: "resend_inaccesible" });
  const timeout = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(Object.assign(new Error("t"), { name: "TimeoutError" })) });
  assert.deepEqual(timeout, { ok: false, retryable: true, reason: "resend_timeout" });
});

test("Resend: 409 concurrente se reintenta; otros 4xx (validación del dominio de pruebas, llave) no", async () => {
  const conc = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(409, { name: "concurrent_idempotent_requests" })) });
  assert.deepEqual(conc, { ok: false, retryable: true, reason: "resend_http_409:concurrent_idempotent_requests" });
  const invalidKey = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(409, { name: "invalid_idempotent_request" })) });
  assert.deepEqual(invalidKey, { ok: false, retryable: false, reason: "resend_http_409:invalid_idempotent_request" });
  const val = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(403, { name: "validation_error", message: "solo a ana@correo.co" })) });
  assert.deepEqual(val, { ok: false, retryable: false, reason: "resend_http_403:validation_error" });
  const auth = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(json(401, { name: "missing_api_key" })) });
  assert.equal(auth.ok, false);
  if (!auth.ok) assert.equal(auth.retryable, false);
});

test("Resend: ni la llave ni el correo del destinatario aparecen en los motivos de error", async () => {
  const bodies = [
    json(403, { name: "validation_error", message: `Key ${KEY} y destino ana@correo.co` }),
    new Response("no es json ana@correo.co", { status: 500 }),
  ];
  for (const res of bodies) {
    const r = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(res) });
    assert.equal(r.ok, false);
    const text = JSON.stringify(r);
    assert.ok(!text.includes(KEY) && !text.includes("ana@correo.co") && !text.includes("correo.co"));
  }
  const failed = await sendEmail(msg, { apiKey: KEY, fetch: fakeFetch(new Error(`boom ${KEY} ana@correo.co`)) });
  assert.ok(!JSON.stringify(failed).includes(KEY));
  assert.ok(!JSON.stringify(failed).includes("ana@correo.co"));
});

test("maskEmail no deja ver el correo completo", () => {
  assert.equal(maskEmail("ana.perez@correo.co"), "a***@correo.co");
  assert.equal(maskEmail("sinarroba"), "***");
});

// ---------- reglas de destino ----------

test("configuración: sin llave no hay correo; remitente por defecto; redirección válida", () => {
  assert.equal(readMailConfig({}), null);
  assert.equal(readMailConfig({ RESEND_API_KEY: "   " }), null);
  const c = readMailConfig({ RESEND_API_KEY: KEY });
  assert.deepEqual(c, { apiKey: KEY, from: "Lotus <onboarding@resend.dev>", sandboxRedirect: null });
  assert.equal(readMailConfig({ RESEND_API_KEY: KEY, MAIL_FROM: "Lotus <avisos@lotus.example>" })?.from, "Lotus <avisos@lotus.example>");
  assert.equal(readMailConfig({ RESEND_API_KEY: KEY, MAIL_SANDBOX_REDIRECT: "no-es-correo" })?.sandboxRedirect, null);
  assert.equal(readMailConfig({ RESEND_API_KEY: KEY, MAIL_SANDBOX_REDIRECT: " dueno@correo.test " })?.sandboxRedirect, "dueno@correo.test");
});

test("destino: sandbox con redirección → a la redirección con [PRUEBA]; sin redirección → nada; real → al pagador; sin llave → nada", () => {
  const withRedirect = readMailConfig({ RESEND_API_KEY: KEY, MAIL_SANDBOX_REDIRECT: "dueno@correo.test" });
  const without = readMailConfig({ RESEND_API_KEY: KEY });
  assert.deepEqual(resolveDestination(withRedirect, { sandbox: true, payerEmail: "ana@correo.co" }),
    { send: true, to: "dueno@correo.test", subjectPrefix: SANDBOX_SUBJECT_PREFIX });
  assert.equal(SANDBOX_SUBJECT_PREFIX, "[PRUEBA] ");
  assert.deepEqual(resolveDestination(without, { sandbox: true, payerEmail: "ana@correo.co" }), { send: false, reason: "sandbox_sin_redireccion" });
  assert.deepEqual(resolveDestination(without, { sandbox: false, payerEmail: "ana@correo.co" }), { send: true, to: "ana@correo.co", subjectPrefix: "" });
  assert.deepEqual(resolveDestination(withRedirect, { sandbox: false, payerEmail: "ana@correo.co" }), { send: true, to: "ana@correo.co", subjectPrefix: "" });
  assert.deepEqual(resolveDestination(null, { sandbox: false, payerEmail: "ana@correo.co" }), { send: false, reason: "sin_llave" });
  assert.deepEqual(resolveDestination(null, { sandbox: true, payerEmail: "ana@correo.co" }), { send: false, reason: "sin_llave" });
  assert.deepEqual(resolveDestination(without, { sandbox: false, payerEmail: "no-es-correo" }), { send: false, reason: "sin_correo" });
});

test("isSandboxCharge: la marca del cobro, el proveedor simulado y MP en sandbox cuentan como prueba", () => {
  assert.equal(isSandboxCharge({ chargeSandbox: true, provider: "mercadopago", mpSandbox: false }), true);
  assert.equal(isSandboxCharge({ chargeSandbox: false, provider: "mock", mpSandbox: false }), true);
  assert.equal(isSandboxCharge({ chargeSandbox: false, provider: "mercadopago", mpSandbox: true }), true, "aunque falló escribir la marca");
  assert.equal(isSandboxCharge({ chargeSandbox: false, provider: "mercadopago", mpSandbox: false }), false);
});

// ---------- orquestación ----------

interface Harness {
  ports: ConfirmationPorts;
  calls: string[];
  sent: EmailMessage[];
  logs: string[];
}
function harness(o: {
  config?: ReturnType<typeof readMailConfig>;
  peek?: Partial<ConfirmationPeek> | null;
  claim?: Partial<ClaimedConfirmation> | null | "throw";
  send?: "ok" | "retryable" | "fatal" | "throw";
  url?: string | null;
  mpSandbox?: boolean;
} = {}): Harness {
  const calls: string[] = [];
  const sent: EmailMessage[] = [];
  const logs: string[] = [];
  const peek: ConfirmationPeek | null = o.peek === null ? null
    : { provider: "mercadopago", sandbox: false, payerEmail: "ana@correo.co", manageTokenHash: "h", ...o.peek };
  const claimData: ClaimedConfirmation = {
    payerName: "Ana Pérez", payerEmail: "ana@correo.co", amountCop: 50_000, frequency: "mensual", installments: 6,
    nextChargeAt: "2027-01-05T20:14:00.000Z", linkTitle: "Plan Premium", merchantName: "Hotel Luna",
    paidAt: "2026-12-05T20:14:00.000Z", sandbox: false, provider: "mercadopago", ...(typeof o.claim === "object" ? o.claim : {}),
  };
  const store: ConfirmationStore = {
    async peek() { calls.push("peek"); return peek; },
    async claim() {
      calls.push("claim");
      if (o.claim === "throw") throw new Error("base caída ana@correo.co");
      return o.claim === null ? null : claimData;
    },
    async finish(_id, ok, count) { calls.push(`finish:${ok}:${count}`); },
  };
  const ports: ConfirmationPorts = {
    config: o.config === undefined ? readMailConfig({ RESEND_API_KEY: KEY, MAIL_SANDBOX_REDIRECT: "dueno@correo.test" }) : o.config,
    store,
    async send(m) {
      calls.push("send"); sent.push(m);
      const mode = o.send ?? "ok";
      if (mode === "throw") throw new Error(`boom ${KEY} ana@correo.co`);
      if (mode === "ok") return { ok: true };
      return { ok: false, retryable: mode === "retryable", reason: mode === "retryable" ? "resend_http_503" : "resend_http_403:validation_error" };
    },
    manageUrl: () => (o.url === undefined ? URL_MANAGE : o.url),
    isSandbox: ({ chargeSandbox, provider }) => isSandboxCharge({ chargeSandbox, provider, mpSandbox: o.mpSandbox ?? false }),
    log: (m) => logs.push(m),
  };
  return { ports, calls, sent, logs };
}

test("flujo: cobro real → un correo al pagador, sin prefijo, y se marca como enviado", async () => {
  const h = harness();
  const out = await runConfirmation(SUB, h.ports);
  assert.deepEqual(out, { status: "enviado" });
  assert.deepEqual(h.calls, ["peek", "claim", "send", "finish:true:false"]);
  assert.deepEqual(h.sent[0].to, ["ana@correo.co"]);
  assert.equal(h.sent[0].subject, "Confirmamos tu suscripción a Plan Premium");
  assert.equal(h.sent[0].idempotencyKey, `confirmacion-suscripcion/${SUB}`);
  assert.equal(h.sent[0].from, DEFAULT_MAIL_FROM);
});

test("flujo: cobro sandbox con redirección → al correo privado, asunto «[PRUEBA] », nunca al pagador", async () => {
  const h = harness({ peek: { sandbox: true }, claim: { sandbox: true } });
  assert.deepEqual(await runConfirmation(SUB, h.ports), { status: "enviado" });
  assert.deepEqual(h.sent[0].to, ["dueno@correo.test"]);
  assert.ok(h.sent[0].subject.startsWith("[PRUEBA] Confirmamos"));
  assert.ok(!JSON.stringify(h.sent[0].to).includes("ana@correo.co"));
});

test("flujo: sandbox sin redirección, sin llave o sin enlace → no envía ni reclama (no gasta intentos)", async () => {
  const noRedirect = harness({ config: readMailConfig({ RESEND_API_KEY: KEY }), peek: { sandbox: true } });
  assert.deepEqual(await runConfirmation(SUB, noRedirect.ports), { status: "omitido", reason: "sandbox_sin_redireccion" });
  assert.deepEqual(noRedirect.calls, ["peek"]);

  const mpSandboxFlag = harness({ config: readMailConfig({ RESEND_API_KEY: KEY }), mpSandbox: true }); // la marca del cobro faltó
  assert.deepEqual(await runConfirmation(SUB, mpSandboxFlag.ports), { status: "omitido", reason: "sandbox_sin_redireccion" });

  const noKey = harness({ config: null });
  assert.deepEqual(await runConfirmation(SUB, noKey.ports), { status: "omitido", reason: "sin_llave" });
  assert.ok(!noKey.calls.includes("claim") && !noKey.calls.includes("send"));

  const noUrl = harness({ url: null });
  assert.deepEqual(await runConfirmation(SUB, noUrl.ports), { status: "omitido", reason: "sin_enlace" });
  assert.deepEqual(noUrl.calls, ["peek"]);

  const noCharge = harness({ peek: null });
  assert.deepEqual(await runConfirmation(SUB, noCharge.ports), { status: "omitido", reason: "sin_cobro_aprobado" });
});

test("flujo: si otro proceso ya reclamó o ya se envió, no se manda un segundo correo", async () => {
  const h = harness({ claim: null });
  assert.deepEqual(await runConfirmation(SUB, h.ports), { status: "omitido", reason: "sin_reclamo" });
  assert.deepEqual(h.calls, ["peek", "claim"]);
  assert.equal(h.sent.length, 0);
});

test("flujo: un fallo de envío no lanza, libera el reclamo con intento contado y no registra el correo (ni enmascarado)", async () => {
  for (const mode of ["retryable", "fatal"] as const) {
    const h = harness({ send: mode });
    const out = await runConfirmation(SUB, h.ports);
    assert.equal(out.status, mode === "retryable" ? "reintentable" : "fallido");
    assert.deepEqual(h.calls.slice(-1), ["finish:false:true"]);
    const logged = h.logs.join("\n");
    assert.ok(logged.includes(`suscripcion:${SUB}`), "el registro lleva el id interno");
    assert.ok(!logged.includes("@") && !logged.includes("ana@correo.co") && !logged.includes(KEY), "ni el correo, ni enmascarado");
  }
});

test("flujo: ninguna excepción se propaga (envío, reclamo, base); tras el reclamo se libera", async () => {
  const sendThrows = harness({ send: "throw" });
  assert.deepEqual(await runConfirmation(SUB, sendThrows.ports), { status: "error" });
  assert.deepEqual(sendThrows.calls.slice(-1), ["finish:false:true"], "el reclamo no queda colgado");
  assert.ok(!sendThrows.logs.join("\n").includes(KEY), "el mensaje de la excepción no se registra");

  const claimThrows = harness({ claim: "throw" });
  assert.deepEqual(await runConfirmation(SUB, claimThrows.ports), { status: "error" });
  assert.ok(!claimThrows.logs.join("\n").includes("ana@correo.co"));

  const storeDown: ConfirmationPorts = {
    ...harness().ports,
    store: { async peek() { throw new Error("caída"); }, async claim() { throw new Error("x"); }, async finish() { throw new Error("x"); } },
  };
  assert.deepEqual(await runConfirmation(SUB, storeDown), { status: "error" });
});

test("flujo: si al reclamar ya no hay destino, se libera sin gastar un intento", async () => {
  // El peek veía un cobro real; al reclamar resulta de prueba y no hay redirección.
  const h = harness({ config: readMailConfig({ RESEND_API_KEY: KEY }), claim: { sandbox: true }, peek: { sandbox: false } });
  assert.deepEqual(await runConfirmation(SUB, h.ports), { status: "omitido", reason: "sandbox_sin_redireccion" });
  assert.deepEqual(h.calls, ["peek", "claim", "finish:false:false"]);
  assert.equal(h.sent.length, 0);
});
