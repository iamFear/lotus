import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveEffectivePlan } from "../../src/lib/plan/effective.ts";
import { RELEASE_TERMS, mpFeeEstimate } from "../../src/lib/payments/fees.ts";
import {
  ACTIVE_BILLING_MODEL, BETA_EFFECTIVE_PLAN, BETA_FREE, chargeBreakdown, lotusFeeForPlan, realPlanId, checkPlanLimit,
  getPlan, monthlyVolumeStatus, perChargeLotusFee, planForMonthlyVolume, releaseTermForPlan,
} from "../../src/lib/payments/billing.ts";
import { mockProvider } from "../../src/lib/payments/mock.ts";
import { getPaymentProvider } from "../../src/lib/payments/index.ts";
import { hashManageToken, isWellFormedToken, newManageToken } from "../../src/lib/payments/tokens.ts";
import { parseCheckout } from "../../src/lib/checkout/payer.ts";

test("mpFeeEstimate: 3,294 % + $800 + IVA 19 %, un solo redondeo al peso", () => {
  // Cobros reales del sandbox de Mercado Pago (comisión con IVA incluido).
  assert.equal(mpFeeEstimate(30_000), 2_128); // (98_820_000+80_000_000)*119/1e7 = 2127,96 → 2128
  assert.equal(mpFeeEstimate(50_000), 2_912); // (164_700_000+80_000_000)*119/1e7 = 2911,93 → 2912
  assert.equal(mpFeeEstimate(100_000), 4_872); // (329_400_000+80_000_000)*119/1e7 = 4871,86 → 4872
  assert.equal(mpFeeEstimate(1_600), 1_015); // (5_270_400+80_000_000)*119/1e7 = 1014,72 → 1015
  for (const bad of [0, -1, 10.5, Number.NaN]) assert.throws(() => mpFeeEstimate(bad), RangeError);
});

test("perChargeLotusFee: 1,5 % + $300 por cuota aprobada", () => {
  assert.equal(perChargeLotusFee(100_000), 1_800);
  assert.equal(perChargeLotusFee(1_500), 323);
  assert.equal(perChargeLotusFee(5_000), 375);
  for (const bad of [0, -1, 10.5, Number.NaN]) assert.throws(() => perChargeLotusFee(bad), RangeError);
});

test("el plazo de retiro no cambia la comisión: tabla de plazos solo con días y etiqueta", () => {
  assert.deepEqual(RELEASE_TERMS.map((t) => [t.id, t.days]), [["t0", 0], ["t14", 14]]);
  assert.equal(mpFeeEstimate(100_000), 4_872);
  assert.equal(mpFeeEstimate(50_000), 2_912);
});

test("planForMonthlyVolume respeta el límite superior inclusivo de cada tramo", () => {
  assert.equal(planForMonthlyVolume(0).id, "gratis");
  assert.equal(planForMonthlyVolume(2_000_000).id, "gratis");
  assert.equal(planForMonthlyVolume(2_000_001).id, "premium");
  assert.equal(planForMonthlyVolume(15_000_000).id, "premium");
  assert.equal(planForMonthlyVolume(15_000_001).id, "pro");
  assert.equal(planForMonthlyVolume(60_000_000).id, "pro");
  assert.equal(planForMonthlyVolume(60_000_001).id, "a_medida");
  assert.equal(planForMonthlyVolume(60_000_001).priceCop, null);
});

test("checkPlanLimit: crear uno más, con aviso al 80 %", () => {
  assert.deepEqual(checkPlanLimit("gratis", "link", 0), { allowed: true, limit: 1, used: 0, warn: true });
  assert.equal(checkPlanLimit("gratis", "link", 1).allowed, false);
  assert.deepEqual(checkPlanLimit("gratis", "subscriber", 10_000), { allowed: true, limit: null, used: 10_000, warn: false });
  assert.equal(checkPlanLimit("premium", "subscriber", 238).warn, false); // ceil(300*0.8)=240; 239 < 240
  assert.equal(checkPlanLimit("premium", "subscriber", 239).warn, true);
  assert.equal(checkPlanLimit("premium", "subscriber", 299).allowed, true);
  assert.equal(checkPlanLimit("premium", "subscriber", 300).allowed, false);
  for (const n of [0, 5_000]) {
    const r = checkPlanLimit("pro", "link", n);
    assert.ok(r.allowed && !r.warn && r.limit === null);
  }
});

test("releaseTermForPlan: Gratis t14; Premium, Pro y A medida t0", () => {
  assert.equal(releaseTermForPlan("gratis"), "t14");
  for (const id of ["premium", "pro", "a_medida"] as const) assert.equal(releaseTermForPlan(id), "t0");
});

test("planes: datos y beta", () => {
  assert.deepEqual(monthlyVolumeStatus("gratis", 2_000_000), { overLimit: false, limit: 2_000_000 });
  assert.equal(monthlyVolumeStatus("gratis", 2_000_001).overLimit, true);
  assert.equal(monthlyVolumeStatus("a_medida", 10 ** 12).overLimit, false);
  assert.equal(getPlan("premium").priceCop, 29_900);
  assert.equal(getPlan("pro").annualPriceCop, 799_000);
  assert.equal(BETA_FREE, true);
  assert.equal(BETA_EFFECTIVE_PLAN, "premium");
});

test("chargeBreakdown: la comisión nunca iguala el cobro y el neto = cobro − comisiones", () => {
  assert.equal(ACTIVE_BILLING_MODEL, "plan");
  for (const model of ["plan", "por_cobro"] as const) {
    for (const a of [1_600, 1_601, 20_000_000]) {
      const b = chargeBreakdown(a, { model });
      assert.ok(b.totalFeeCop >= 0 && b.totalFeeCop < a, `${model} ${a}`);
      assert.equal(b.netCop, a - b.totalFeeCop);
      assert.equal(b.totalFeeCop, b.gatewayFeeCop + b.lotusFeeCop);
    }
  }
  assert.equal(chargeBreakdown(100_000, { model: "plan" }).lotusFeeCop, 0);
  assert.equal(chargeBreakdown(100_000, { model: "plan" }).totalFeeCop, 4_872);
  assert.equal(chargeBreakdown(100_000, { model: "por_cobro" }).lotusFeeCop, 1_800);
  assert.equal(chargeBreakdown(100_000, { model: "por_cobro" }).netCop, 100_000 - 4_872 - 1_800);
  assert.deepEqual(chargeBreakdown(100_000), chargeBreakdown(100_000, { model: ACTIVE_BILLING_MODEL }));
});

test("lotusFeeForPlan: 1 % con un solo redondeo en Gratis; 0 en Premium, Pro y A medida", () => {
  assert.equal(getPlan("gratis").lotusFeeBps, 100);
  assert.equal(lotusFeeForPlan("gratis", 100_000), 1_000);
  assert.equal(lotusFeeForPlan("gratis", 1_600), 16);
  assert.equal(lotusFeeForPlan("gratis", 1_650), 17); // 16,5 → mitades hacia arriba
  assert.equal(lotusFeeForPlan("gratis", 1_649), 16);
  for (const p of ["premium", "pro", "a_medida"] as const) {
    assert.equal(getPlan(p).lotusFeeBps, 0);
    assert.equal(lotusFeeForPlan(p, 100_000), 0);
  }
  assert.throws(() => lotusFeeForPlan("gratis", 0), RangeError);
  assert.throws(() => lotusFeeForPlan("gratis", 10.5), RangeError);
});

test("chargeBreakdown con plan Gratis: Mercado Pago + Lotus (línea propia) y neto", () => {
  const b = chargeBreakdown(100_000, { planId: "gratis" });
  assert.deepEqual(b, { amountCop: 100_000, gatewayFeeCop: 4_872, lotusFeeCop: 1_000, totalFeeCop: 5_872, netCop: 94_128 });
  assert.equal(chargeBreakdown(100_000, { planId: "premium" }).lotusFeeCop, 0);
  assert.equal(chargeBreakdown(100_000, { planId: "pro" }).netCop, 100_000 - 4_872);
  for (const a of [1_600, 1_601, 20_000_000]) {
    const g = chargeBreakdown(a, { planId: "gratis" });
    assert.ok(g.totalFeeCop < a);
    assert.equal(g.netCop, a - g.gatewayFeeCop - g.lotusFeeCop);
  }
  // El modelo alterno por cobro no suma además el 1 % del plan.
  assert.equal(chargeBreakdown(100_000, { model: "por_cobro", planId: "gratis" }).lotusFeeCop, 1_800);
});

test("la comisión real sigue el plan REAL del comercio: el simulado no la cambia", () => {
  assert.equal(realPlanId(), BETA_EFFECTIVE_PLAN);
  // Un administrador que simula Gratis ve los límites de Gratis, pero el cobro se calcula con el plan real.
  const sim = resolveEffectivePlan({ userIsAdmin: true, simulated: "gratis" });
  assert.equal(sim.planId, "gratis");
  assert.equal(chargeBreakdown(100_000).lotusFeeCop, 0);
  assert.deepEqual(chargeBreakdown(100_000), chargeBreakdown(100_000, { planId: realPlanId() }));
  assert.equal(chargeBreakdown(100_000, { planId: sim.planId }).lotusFeeCop, 1_000); // solo si alguien pasa el plan simulado a propósito
});

test("el proveedor mock aprueba, rechaza bajo pedido y no repite referencias", async () => {
  const input = { idempotencyKey: "k", amountCop: 50_000, frequency: "mensual", installments: 6, payer: { name: "Ana", email: "a@b.co", phone: null } };
  const a = await mockProvider.startSubscription(input);
  const b = await mockProvider.startSubscription(input);
  assert.equal(a.status, "approved");
  assert.ok(a.status === "approved" && b.status === "approved" && a.providerRef !== b.providerRef && a.chargeRef !== b.chargeRef);
  const r = await mockProvider.startSubscription({ ...input, simulate: "rechazado" });
  assert.equal(r.status, "rejected");
  const c = await mockProvider.chargeInstallment({ providerRef: "x", installmentNo: 2, amountCop: 50_000, idempotencyKey: "k2" });
  assert.equal(c.status, "approved");
  assert.equal((await mockProvider.chargeInstallment({ providerRef: "x", installmentNo: 2, amountCop: 50_000, idempotencyKey: "k3", simulate: "rechazado" })).status, "rejected");
  await mockProvider.cancelSubscription("x"); // idempotente, no lanza
});

test("getPaymentProvider usa el mock por defecto y falla con ids no registrados", () => {
  assert.equal(getPaymentProvider(undefined).id, "mock");
  assert.equal(getPaymentProvider("").id, "mock");
  assert.equal(getPaymentProvider(" mock ").id, "mock");
  assert.equal(getPaymentProvider("mercadopago").id, "mercadopago"); // registrado en MP-03
  assert.equal(getPaymentProvider("mercadopago").managesSchedule, true);
  assert.equal(getPaymentProvider("mock").managesSchedule, false);
  assert.throws(() => getPaymentProvider("stripe"), /no disponible/);
});

test("tokens de gestión: 256 bits, hash estable, solo el hash se guarda", () => {
  const a = newManageToken();
  const b = newManageToken();
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.notEqual(a.token, b.token);
  assert.equal(hashManageToken(a.token), a.hash);
  assert.notEqual(a.hash, a.token);
  assert.ok(isWellFormedToken(a.token));
  for (const bad of ["", "corto", "a".repeat(44), `${"a".repeat(42)}!`, undefined, 42]) assert.ok(!isWellFormedToken(bad));
});

const f = (o: Record<string, string>) => {
  const x = new FormData();
  for (const [k, v] of Object.entries(o)) x.set(k, v);
  return x;
};

test("parseCheckout normaliza y exige aceptar condiciones", () => {
  const ok = parseCheckout(f({ name: "  María  José  Pérez ", email: " Ana@Correo.CO ", phone: "300 123 4567", terms: "on", simulate: "rechazado" }));
  assert.ok(ok.ok);
  assert.deepEqual(ok.value, { payer: { name: "María José Pérez", email: "ana@correo.co", phone: "+573001234567" }, simulate: "rechazado" });

  const noPhone = parseCheckout(f({ name: "Ana", email: "a@b.co", terms: "on" }));
  assert.ok(noPhone.ok && noPhone.value.payer.phone === null && noPhone.value.simulate === undefined);

  const bad = parseCheckout(f({ name: "R2D2", email: "x", phone: "123", simulate: "otro" }));
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["email", "name", "phone", "terms"]);
  assert.ok(!parseCheckout(f({ name: "Ana", email: "a@b.co" })).ok); // sin terms
});
