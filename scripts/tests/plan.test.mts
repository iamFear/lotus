import assert from "node:assert/strict";
import { test } from "node:test";
import { BETA_EFFECTIVE_PLAN, LOTUS_PLANS, getPlan } from "../../src/lib/payments/billing.ts";
import { parseSimulatedPlan, resolveEffectivePlan } from "../../src/lib/plan/effective.ts";
import {
  LINK_LIMIT_MESSAGE, PLAN_PAGE, SUBSCRIBER_LIMIT_MESSAGE, decideNewLink, decideNewSubscriber,
} from "../../src/lib/plan/limits.ts";
import { meterLevel, monthlyNotice, parseUsageRow, planForUsage, usageMeters } from "../../src/lib/plan/usage.ts";
import { isAdmin } from "../../src/lib/payouts/admin.ts";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

test("plan efectivo: por defecto es el de la beta (Premium)", () => {
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: false, simulated: null }), { planId: BETA_EFFECTIVE_PLAN, simulating: false });
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: true, simulated: null }), { planId: BETA_EFFECTIVE_PLAN, simulating: false });
});

test("plan efectivo: el administrador con simulación ve ese plan; sin simulación o con 'premium', el de la beta", () => {
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: true, simulated: "gratis" }), { planId: "gratis", simulating: true });
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: true, simulated: "pro" }), { planId: "pro", simulating: true });
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: true, simulated: "premium" }), { planId: "premium", simulating: false });
});

test("plan efectivo: quien no es administrador ignora la simulación aunque exista", () => {
  for (const s of ["gratis", "pro", "premium"]) {
    assert.deepEqual(resolveEffectivePlan({ userIsAdmin: false, simulated: s }), { planId: BETA_EFFECTIVE_PLAN, simulating: false });
  }
});

test("plan efectivo: valores inválidos o a_medida no se aceptan como simulación", () => {
  for (const s of ["a_medida", "PRO", "", null, undefined, 3, {}]) assert.equal(parseSimulatedPlan(s), null);
  assert.deepEqual(resolveEffectivePlan({ userIsAdmin: true, simulated: "a_medida" }), { planId: BETA_EFFECTIVE_PLAN, simulating: false });
});

test("administrador: solo los ids de LOTUS_ADMIN_USER_IDS (la simulación depende de esto)", () => {
  assert.equal(isAdmin(ADMIN, ADMIN), true);
  assert.equal(isAdmin(OTHER, ADMIN), false);
  assert.equal(isAdmin(OTHER, undefined), false);
  assert.equal(isAdmin(null, ADMIN), false);
});

test("límite de links: bloquea en el límite exacto (Gratis = 1) y avisa antes", () => {
  assert.equal(getPlan("gratis").maxActiveLinks, 1);
  assert.deepEqual(decideNewLink("gratis", 0), { allowed: true, warn: true }); // el 1.º ya llega al 100 %
  assert.deepEqual(decideNewLink("gratis", 1), { allowed: false });
  assert.deepEqual(decideNewLink("gratis", 40), { allowed: false });
});

test("límite de links: Premium y Pro no tienen tope", () => {
  for (const p of ["premium", "pro", "a_medida"] as const) assert.deepEqual(decideNewLink(p, 10_000), { allowed: true, warn: false });
});

test("límite de links: el mensaje al comercio es claro y lleva a /dashboard/plan", () => {
  assert.match(LINK_LIMIT_MESSAGE, /límite de links activos/);
  assert.equal(PLAN_PAGE, "/dashboard/plan");
});

test("límite de suscriptores: bloquea en el límite exacto y avisa al 80 %", () => {
  assert.equal(getPlan("gratis").maxActiveSubscribers, null); // Gratis: suscriptores sin tope de cantidad
  assert.equal(getPlan("premium").maxActiveSubscribers, 300);
  assert.deepEqual(decideNewSubscriber("gratis", 1_000_000), { allowed: true, warn: false });
  assert.deepEqual(decideNewSubscriber("premium", 238), { allowed: true, warn: false });
  assert.deepEqual(decideNewSubscriber("premium", 239), { allowed: true, warn: true }); // la 240.ª = 80 % de 300
  assert.deepEqual(decideNewSubscriber("premium", 299), { allowed: true, warn: true });
  assert.deepEqual(decideNewSubscriber("premium", 300), { allowed: false });
  assert.deepEqual(decideNewSubscriber("pro", 1_000_000), { allowed: true, warn: false });
});

test("límite de suscriptores: el mensaje al pagador no revela plan, límites ni al comercio", () => {
  assert.equal(SUBSCRIBER_LIMIT_MESSAGE, "Este link no está recibiendo nuevas suscripciones por ahora.");
  const leaks = [/plan/i, /gratis/i, /premium/i, /\bpro\b/i, /l[ií]mite/i, /\b25\b/, /\b300\b/, /Lotus/i];
  for (const re of leaks) assert.doesNotMatch(SUBSCRIBER_LIMIT_MESSAGE, re);
});

test("uso: lectura de la fila del RPC (bigint llega como número o texto) y rechazo de datos inválidos", () => {
  assert.deepEqual(parseUsageRow([{ active_links: 2, active_subscribers: "7", month_collected_cop: "1500000" }]),
    { activeLinks: 2, activeSubscribers: 7, monthCollectedCop: 1_500_000 });
  assert.deepEqual(parseUsageRow({ active_links: 0, active_subscribers: 0, month_collected_cop: 0 }),
    { activeLinks: 0, activeSubscribers: 0, monthCollectedCop: 0 });
  assert.equal(parseUsageRow([]), null);
  assert.equal(parseUsageRow(null), null);
  assert.equal(parseUsageRow([{ active_links: -1, active_subscribers: 0, month_collected_cop: 0 }]), null);
  assert.equal(parseUsageRow([{ active_links: 1, active_subscribers: null, month_collected_cop: 0 }]), null);
});

test("barras de uso: niveles al 80 % y al 100 %, sin tope = ilimitado", () => {
  assert.equal(meterLevel(0, 25), "ok");
  assert.equal(meterLevel(19, 25), "ok");
  assert.equal(meterLevel(20, 25), "warn");
  assert.equal(meterLevel(24, 25), "warn");
  assert.equal(meterLevel(25, 25), "full");
  assert.equal(meterLevel(30, 25), "full");
  assert.equal(meterLevel(999, null), "unlimited");
  const m = usageMeters("gratis", { activeLinks: 1, activeSubscribers: 20, monthCollectedCop: 1_000_000 });
  assert.deepEqual(m.map((x) => [x.key, x.level, x.percent]), [["links", "full", 100], ["subscribers", "unlimited", null], ["monthly", "ok", 50]]);
  const pro = usageMeters("pro", { activeLinks: 50, activeSubscribers: 5000, monthCollectedCop: 0 });
  assert.deepEqual(pro.map((x) => [x.level, x.percent]), [["unlimited", null], ["unlimited", null], ["ok", 0]]);
});

test("plan que corresponde al uso: el menor cuyos topes lo cubren (límites inclusivos)", () => {
  const u = (activeLinks: number, activeSubscribers: number, monthCollectedCop: number) => ({ activeLinks, activeSubscribers, monthCollectedCop });
  assert.equal(planForUsage(u(0, 0, 0)), "gratis");
  assert.equal(planForUsage(u(1, 5_000, 2_000_000)), "gratis"); // sin tope de suscriptores
  assert.equal(planForUsage(u(2, 25, 0)), "premium");
  assert.equal(planForUsage(u(1, 1, 2_000_001)), "premium");
  assert.equal(planForUsage(u(1, 300, 15_000_000)), "premium");
  assert.equal(planForUsage(u(1, 301, 0)), "gratis"); // Gratis no limita suscriptores
  assert.equal(planForUsage(u(2, 301, 0)), "pro");
  assert.equal(planForUsage(u(1, 1, 60_000_000)), "pro");
  assert.equal(planForUsage(u(1, 1, 60_000_001)), "a_medida");
});

test("monto mensual: solo avisa al pasar el tope (mes de gracia, nada se bloquea)", () => {
  assert.equal(monthlyNotice("premium", 15_000_000), "none");
  assert.equal(monthlyNotice("premium", 15_000_001), "over");
  assert.equal(monthlyNotice("a_medida", 10 ** 12), "none");
  // No existe ninguna función de bloqueo por monto: decideNew* no recibe el monto.
  assert.deepEqual(decideNewLink("gratis", 0), { allowed: true, warn: true });
});

test("los datos de los planes salen de LOTUS_PLANS (no se duplican)", () => {
  assert.deepEqual(LOTUS_PLANS.filter((p) => p.id !== "a_medida").map((p) => [p.id, p.priceCop]), [["gratis", 0], ["premium", 29_900], ["pro", 79_900]]);
});

import { limitDialogTitle, limitExplanation, planPerks, upgradeCards, upgradeOptions } from "../../src/lib/plan/limitDialog.ts";

test("diálogo de límite: solo se ofrecen planes superiores al actual", () => {
  assert.deepEqual(upgradeOptions("gratis").map((p) => p.id), ["premium", "pro"]);
  assert.deepEqual(upgradeOptions("premium").map((p) => p.id), ["pro"]);
  assert.deepEqual(upgradeOptions("pro"), []);
  assert.deepEqual(upgradeOptions("a_medida"), []);
});

test("diálogo de límite: tarjetas con precio y ventajas tomadas de los datos del plan", () => {
  const [premium, pro] = upgradeCards("gratis");
  assert.match(premium.priceLabel, /29\.900/);
  assert.match(pro.priceLabel, /79\.900/);
  assert.ok(premium.perks.includes("Links activos sin límite"));
  assert.ok(premium.perks.some((x) => /mismo día/.test(x) && /sin comisión de Lotus/.test(x)));
  assert.ok(pro.perks.includes("Suscriptores sin límite"));
  assert.ok(planPerks(getPlan("premium")).length <= 3);
});

test("diálogo de límite: la explicación usa el plan y su tope reales", () => {
  assert.equal(limitExplanation("gratis"), "Tu plan Gratis permite 1 link activo y ya lo usas.");
  assert.equal(limitExplanation("pro"), "Llegaste al límite de links activos de tu plan.");
  assert.equal(limitDialogTitle("create"), "No pudimos crear el link");
  assert.equal(limitDialogTitle("reactivate"), "No pudimos crear ni reactivar el link");
});
