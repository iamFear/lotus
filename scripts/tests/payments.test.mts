import assert from "node:assert/strict";
import { test } from "node:test";
import { lotusFee, netAfterFee } from "../../src/lib/payments/fees.ts";
import { mockProvider } from "../../src/lib/payments/mock.ts";
import { getPaymentProvider } from "../../src/lib/payments/index.ts";
import { hashManageToken, isWellFormedToken, newManageToken } from "../../src/lib/payments/tokens.ts";
import { parseCheckout } from "../../src/lib/checkout/payer.ts";

test("lotusFee reproduce la tabla de la nota de comisión (4,49 % + $1.200)", () => {
  assert.equal(lotusFee(10_000), 1_649);
  assert.equal(lotusFee(20_000), 2_098);
  assert.equal(lotusFee(50_000), 3_445);
  assert.equal(lotusFee(100_000), 5_690);
  assert.equal(lotusFee(300_000), 14_670);
  assert.equal(netAfterFee(100_000), 94_310);
});

test("lotusFee redondea una sola vez (mitad hacia arriba) y nunca iguala la cuota mínima", () => {
  assert.equal(lotusFee(1_500), 1_267); // 67,35 → 67
  assert.equal(lotusFee(5_000), 1_425); // 224,5 → 225 (mitad hacia arriba)
  for (const a of [1_500, 1_501, 2_000, 9_999, 20_000_000]) assert.ok(lotusFee(a) < a);
  for (const bad of [0, -1, 10.5, Number.NaN]) assert.throws(() => lotusFee(bad), RangeError);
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
