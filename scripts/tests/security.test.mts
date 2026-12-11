import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEV_PEPPER, clientIpFrom, createMemoryStore, hashRateKey, rateLimit, withFallback, type RateCheck, type RateStore,
} from "../../src/lib/security/rateLimit.ts";
import { LIMITS } from "../../src/lib/security/limits.ts";
import { formatSafeLog, safeLog } from "../../src/lib/security/log.ts";
import { receiveWebhook, type Deps } from "../../src/lib/payments/mp-events.ts";
import { PLAN_LINK_LIMIT_CODE, isPlanLinkLimitError, maxActiveLinksFor } from "../../src/lib/plan/effective.ts";
import { BETA_EFFECTIVE_PLAN } from "../../src/lib/payments/billing.ts";

const ipCheck = (limit: number, windowSeconds = 60, value = "203.0.113.7"): RateCheck => ({ kind: "ip", value, limit, windowSeconds });

test("rateLimit: pasa hasta el límite exacto y bloquea el siguiente con Retry-After", async () => {
  const t = 1_000_000;
  const store = createMemoryStore(() => t);
  const run = () => rateLimit({ scope: "login", checks: [ipCheck(3)] }, { store });
  for (let i = 0; i < 3; i++) assert.equal((await run()).allowed, true, `intento ${i + 1}`);
  const blocked = await run();
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter >= 1 && blocked.retryAfter <= 60);
  assert.equal(blocked.degraded, false);
});

test("rateLimit: la ventana fija se reinicia al pasar al siguiente cubo", async () => {
  let t = 60_000; // justo al inicio de una ventana de 60 s
  const store = createMemoryStore(() => t);
  const run = () => rateLimit({ scope: "login", checks: [ipCheck(1)] }, { store });
  assert.equal((await run()).allowed, true);
  assert.equal((await run()).allowed, false);
  t += 60_000;
  assert.equal((await run()).allowed, true, "otra ventana, contador nuevo");
});

test("rateLimit: IP y correo cuentan por separado y gana el primero que se excede", async () => {
  const store = createMemoryStore(() => 0);
  const checks = (email: string): RateCheck[] => [ipCheck(100), { kind: "email", value: email, limit: 2, windowSeconds: 60 }];
  const run = (email: string) => rateLimit({ scope: "login", checks: checks(email) }, { store });
  assert.equal((await run("a@x.co")).allowed, true);
  assert.equal((await run("a@x.co")).allowed, true);
  assert.equal((await run("a@x.co")).allowed, false, "tercer intento al mismo correo");
  assert.equal((await run("b@x.co")).allowed, true, "otro correo, misma IP: pasa");
});

test("rateLimit: quien ya está bloqueado por IP no gasta el contador del correo ajeno", async () => {
  const hits: string[] = [];
  const store: RateStore = { async hit(key) { hits.push(key); return { allowed: false, retryAfterSeconds: 5 }; } };
  const r = await rateLimit({ scope: "login", checks: [ipCheck(1), { kind: "email", value: "v@x.co", limit: 5, windowSeconds: 60 }] }, { store });
  assert.equal(r.allowed, false);
  assert.equal(hits.length, 1, "se detiene en la primera comprobación excedida");
});

test("rateLimit: las llaves son hashes; ni la IP ni el correo viajan en claro, y el pepper cambia el hash", async () => {
  const keys: string[] = [];
  const store: RateStore = { async hit(key) { keys.push(key); return { allowed: true, retryAfterSeconds: 1 }; } };
  await rateLimit({ scope: "login", checks: [ipCheck(5), { kind: "email", value: "ana@correo.co", limit: 5, windowSeconds: 60 }] }, { store, pepper: "p1" });
  assert.equal(keys.length, 2);
  for (const k of keys) assert.match(k, /^[0-9a-f]{64}$/);
  assert.ok(!keys.join("").includes("203.0.113.7") && !keys.join("").includes("ana@correo.co"));
  assert.notEqual(hashRateKey("p1", "login", "ip", "1.2.3.4"), hashRateKey("p2", "login", "ip", "1.2.3.4"));
  assert.notEqual(hashRateKey("p1", "login", "ip", "1.2.3.4"), hashRateKey("p1", "register", "ip", "1.2.3.4"), "el ámbito separa los contadores");
  assert.equal(hashRateKey(DEV_PEPPER, "login", "ip", "1.2.3.4"), hashRateKey(DEV_PEPPER, "login", "ip", "1.2.3.4"), "estable");
});

test("rateLimit: si el almacén falla, falla ABIERTA con aviso sin datos personales", async () => {
  const logs: string[] = [];
  const store: RateStore = { async hit() { throw new Error("falló con ana@correo.co y 203.0.113.7"); } };
  const r = await rateLimit({ scope: "checkout", checks: [ipCheck(1)] }, { store, log: (c) => logs.push(c) });
  assert.deepEqual(r, { allowed: true, retryAfter: 0, degraded: true });
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes("@") && !logs[0].includes("203.0.113.7"), "el mensaje del error no se registra");
});

test("withFallback: con la base caída se cuenta en memoria y el límite sigue vigente", async () => {
  const down: RateStore = { async hit() { throw new Error("caída"); } };
  const store = withFallback(down, createMemoryStore(() => 0));
  const run = () => rateLimit({ scope: "login", checks: [ipCheck(2)] }, { store });
  assert.equal((await run()).allowed, true);
  assert.equal((await run()).allowed, true);
  assert.equal((await run()).allowed, false);
});

test("rateLimit: sin valor (sin IP) no se cuenta nada", async () => {
  let called = 0;
  const store: RateStore = { async hit() { called++; return { allowed: true, retryAfterSeconds: 1 }; } };
  await rateLimit({ scope: "login", checks: [{ kind: "ip", value: "", limit: 1, windowSeconds: 60 }] }, { store });
  assert.equal(called, 0);
});

test("clientIpFrom: Vercel primero, X-Forwarded-For solo su primer elemento, basura → «desconocida», IPv6 por /64", () => {
  const h = (o: Record<string, string>) => (n: string) => o[n.toLowerCase()] ?? null;
  assert.equal(clientIpFrom(h({ "x-vercel-forwarded-for": "198.51.100.4", "x-forwarded-for": "9.9.9.9" })), "198.51.100.4");
  assert.equal(clientIpFrom(h({ "x-real-ip": "198.51.100.5" })), "198.51.100.5");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "198.51.100.6, 10.0.0.1, 10.0.0.2" })), "198.51.100.6");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "no-es-una-ip" })), "desconocida");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "999.1.1.1" })), "desconocida");
  assert.equal(clientIpFrom(h({})), "desconocida");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" })), "2001:db8:1:2");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "2001:db8:1:2:ffff::1" })), "2001:db8:1:2");
});

test("límites: todos son positivos y el de IP es más holgado que el de un objetivo concreto", () => {
  for (const [scope, rules] of Object.entries(LIMITS)) {
    for (const [kind, r] of Object.entries(rules)) {
      assert.ok(r.limit >= 1 && r.windowSeconds >= 1 && r.windowSeconds <= 86400, `${scope}.${kind}`);
    }
  }
  assert.ok(LIMITS.login.ip.limit > LIMITS.login.email.limit);
  assert.ok(LIMITS.manageCancel.ip.limit > LIMITS.manageCancel.token.limit);
  assert.ok(LIMITS.webhook.ip.limit >= 600, "Mercado Pago llega en ráfagas desde pocas IPs");
});

// ---------- webhook ----------

const base = { rawBody: "{}", searchParams: new URLSearchParams(), header: () => null };

test("webhook: sin firma válida responde 401 y NO consulta el límite (no gasta la base en tráfico anónimo)", async () => {
  let asked = 0;
  const res = await receiveWebhook(base, {
    secret: "s".repeat(32), log: () => {}, store: {} as Deps["store"], reader: {} as Deps["reader"],
    limiter: async () => { asked++; return { allowed: false, retryAfter: 9 }; },
  });
  assert.equal(res.status, 401);
  assert.equal(asked, 0);
});

// ---------- registros ----------

test("safeLog: deja código e ids internos; descarta campos sensibles y tapa valores con forma de dato personal", () => {
  const line = formatSafeLog("mp-webhook", "mp_http_500", {
    suscripcion: "33333333-3333-4333-8333-333333333333", email: "ana@correo.co", payerId: "123", body: "{\"x\":1}",
    detalle: "ana@correo.co", estado: 500, telefono: "3001234567",
  });
  assert.equal(line, "[mp-webhook] mp_http_500 suscripcion=33333333-3333-4333-8333-333333333333 detalle=[omitido] estado=500");
  assert.ok(!line.includes("@"));
  assert.equal(formatSafeLog("x", "texto libre con ana@correo.co"), "[x] texto_libre_con_ana_correo.co");
});

test("safeLog: nunca lanza aunque el destino falle", () => {
  safeLog("x", "y", {}, "warn", { info() {}, warn() { throw new Error("boom"); }, error() {} });
});

// ---------- tope de links (servidor) ----------

test("tope de links: sale del modelo de planes (beta Premium → sin tope) y el error de la base se reconoce por su código", () => {
  assert.equal(maxActiveLinksFor(BETA_EFFECTIVE_PLAN), null);
  assert.equal(maxActiveLinksFor("gratis"), 1);
  assert.equal(PLAN_LINK_LIMIT_CODE, "plan_link_limit");
  assert.equal(isPlanLinkLimitError({ message: "plan_link_limit" }), true);
  assert.equal(isPlanLinkLimitError({ message: "new row violates row-level security policy" }), false);
  assert.equal(isPlanLinkLimitError(null), false);
});
