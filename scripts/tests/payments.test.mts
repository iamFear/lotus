import assert from "node:assert/strict";
import { test } from "node:test";
import { RELEASE_TERMS, mpFeeEstimate } from "../../src/lib/payments/fees.ts";
import {
  ACTIVE_BILLING_MODEL, BETA_EFFECTIVE_PLAN, BETA_FREE, chargeBreakdown, checkPlanLimit, effectiveReleaseTerm,
  getPlan, monthlyVolumeStatus, perChargeLotusFee, planForMonthlyVolume,
} from "../../src/lib/payments/billing.ts";
import { mockProvider } from "../../src/lib/payments/mock.ts";
import { getPaymentProvider } from "../../src/lib/payments/index.ts";
import { hashManageToken, isWellFormedToken, newManageToken } from "../../src/lib/payments/tokens.ts";
import { parseCheckout } from "../../src/lib/checkout/payer.ts";

test("mpFeeEstimate: 3,29 % + $800 + IVA 19 %, un solo redondeo al peso", () => {
  assert.equal(mpFeeEstimate(100_000), 4_867);
  assert.equal(mpFeeEstimate(1_500), 1_011);
  assert.equal(mpFeeEstimate(50_000), 2_910); // (16_450_000+8_000_000)*119 = 2_909_550_000 → +500_000 → 2_910_050_000/1e6
  for (const bad of [0, -1, 10.5, Number.NaN]) assert.throws(() => mpFeeEstimate(bad), RangeError);
});

test("perChargeLotusFee: 1,5 % + $300 por cuota aprobada", () => {
  assert.equal(perChargeLotusFee(100_000), 1_800);
  assert.equal(perChargeLotusFee(1_500), 323);
  assert.equal(perChargeLotusFee(5_000), 375);
  for (const bad of [0, -1, 10.5, Number.NaN]) assert.throws(() => perChargeLotusFee(bad), RangeError);
});

test("mpFeeEstimate por plazo de liberación (3,29 % / 2,99 % / 2,79 % + $800 + IVA)", () => {
  assert.equal(mpFeeEstimate(100_000, "t0"), 4_867);
  assert.equal(mpFeeEstimate(100_000, "t7"), 4_510); // (29_900_000+8_000_000)*119 = 4_510_100_000
  assert.equal(mpFeeEstimate(100_000, "t14"), 4_272); // (27_900_000+8_000_000)*119 = 4_272_100_000
  assert.equal(mpFeeEstimate(100_000), mpFeeEstimate(100_000, "t0"));
  assert.deepEqual(RELEASE_TERMS.map((t) => t.percentBps), [329, 299, 279]);
  assert.throws(() => mpFeeEstimate(100_000, "t30" as never), RangeError);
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
  const g2 = checkPlanLimit("gratis", "link", 2);
  assert.deepEqual(g2, { allowed: true, limit: 3, used: 2, warn: true });
  assert.equal(checkPlanLimit("gratis", "link", 3).allowed, false);
  assert.equal(checkPlanLimit("gratis", "link", 0).warn, false);
  assert.equal(checkPlanLimit("premium", "subscriber", 238).warn, false); // ceil(300*0.8)=240; 239 < 240
  assert.equal(checkPlanLimit("premium", "subscriber", 239).warn, true);
  assert.equal(checkPlanLimit("premium", "subscriber", 299).allowed, true);
  assert.equal(checkPlanLimit("premium", "subscriber", 300).allowed, false);
  for (const n of [0, 5_000]) {
    const r = checkPlanLimit("pro", "link", n);
    assert.ok(r.allowed && !r.warn && r.limit === null);
  }
});

test("effectiveReleaseTerm y allowedReleaseTerms según plan", () => {
  assert.equal(effectiveReleaseTerm("gratis", "t0"), "t14");
  assert.equal(effectiveReleaseTerm("gratis", "t7"), "t14");
  assert.equal(effectiveReleaseTerm("premium", "t7"), "t7");
  assert.equal(effectiveReleaseTerm("pro", "t0"), "t0");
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
    for (const term of ["t0", "t7", "t14"] as const) {
      for (const a of [1_500, 1_501, 20_000_000]) {
        const b = chargeBreakdown(a, { model, term });
        assert.ok(b.totalFeeCop >= 0 && b.totalFeeCop < a, `${model} ${term} ${a}`);
        assert.equal(b.netCop, a - b.totalFeeCop);
        assert.equal(b.totalFeeCop, b.gatewayFeeCop + b.lotusFeeCop);
      }
    }
  }
  assert.equal(chargeBreakdown(100_000, { model: "plan" }).lotusFeeCop, 0);
  assert.equal(chargeBreakdown(100_000, { model: "plan" }).totalFeeCop, 4_867);
  assert.equal(chargeBreakdown(100_000, { model: "plan", term: "t14" }).totalFeeCop, 4_272);
  assert.equal(chargeBreakdown(100_000, { model: "por_cobro" }).lotusFeeCop, 1_800);
  assert.equal(chargeBreakdown(100_000, { model: "por_cobro" }).netCop, 100_000 - 4_867 - 1_800);
  assert.deepEqual(chargeBreakdown(100_000), chargeBreakdown(100_000, { model: ACTIVE_BILLING_MODEL, term: "t0" }));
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
  assert.throws(() => getPaymentProvider("mercadopago"), /no disponible/);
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
