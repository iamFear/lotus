import assert from "node:assert/strict";
import { test } from "node:test";
import { accountLast4, maskedAccount, parsePayoutAccount } from "../../src/lib/payouts/bank.ts";
import { isAdmin, parseAdminIds, payoutAccountRequired } from "../../src/lib/payouts/admin.ts";
import { effectiveReleaseDays, releaseDaysForPlan, releaseLine } from "../../src/lib/payouts/plan.ts";

const good = {
  holderName: "  Ana   Pérez ", documentType: "CC", documentNumber: "1.020.304-050", bankName: "Bancolombia",
  accountType: "ahorros", accountNumber: "123 4567 8901",
};

test("parsePayoutAccount normaliza documento y cuenta y acepta datos válidos", () => {
  const r = parsePayoutAccount(good);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.value.holderName, "Ana Pérez");
  assert.equal(r.value.documentNumber, "1020304050");
  assert.equal(r.value.accountNumber, "12345678901");
});

test("parsePayoutAccount rechaza formatos inválidos campo por campo", () => {
  const bad = (patch: Record<string, string>) => {
    const r = parsePayoutAccount({ ...good, ...patch });
    assert.equal(r.ok, false);
    return r.ok ? {} : r.errors;
  };
  assert.ok(bad({ holderName: "Al" }).holderName);
  assert.ok(bad({ documentType: "TI" }).documentType);
  assert.ok(bad({ documentNumber: "123" }).documentNumber);
  assert.ok(bad({ documentNumber: "12345*67" }).documentNumber);
  assert.ok(bad({ bankName: "" }).bankName);
  assert.ok(bad({ accountType: "vista" }).accountType);
  assert.ok(bad({ accountNumber: "12345" }).accountNumber);
  assert.ok(bad({ accountNumber: "abc123456" }).accountNumber);
  assert.ok(bad({ accountNumber: "1".repeat(21) }).accountNumber);
  assert.equal(parsePayoutAccount({}).ok, false);
});

test("last4 y enmascarado: solo se muestran 4 dígitos", () => {
  assert.equal(accountLast4("12345678901"), "8901");
  assert.equal(maskedAccount("8901"), "•••• 8901");
  assert.equal(maskedAccount("12345678901"), "•••• 8901");
  assert.equal(maskedAccount(null), "••••");
});

test("días de retiro por plan: Gratis a 14 días, el resto el mismo día", () => {
  assert.equal(releaseDaysForPlan("gratis"), 14);
  for (const p of ["premium", "pro", "a_medida"] as const) assert.equal(releaseDaysForPlan(p), 0);
  assert.equal(effectiveReleaseDays(), 0); // beta: todos operan como Premium
  assert.equal(releaseLine(0), "Retiras el mismo día.");
  assert.match(releaseLine(14), /14 días/);
});

test("administradores: lista por variable de entorno; vacía = nadie", () => {
  const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222";
  assert.equal(parseAdminIds(undefined).size, 0);
  assert.deepEqual([...parseAdminIds(` ${a.toUpperCase()} , basura,${b}`)].sort(), [a, b]);
  assert.equal(isAdmin(a, `${a},${b}`), true);
  assert.equal(isAdmin("33333333-3333-4333-8333-333333333333", `${a},${b}`), false);
  assert.equal(isAdmin(null, a), false);
  assert.equal(isAdmin(a, ""), false);
});

test("la regla de activación solo aplica con un proveedor distinto de mock", () => {
  assert.equal(payoutAccountRequired("mock"), false);
  assert.equal(payoutAccountRequired("mercadopago"), true);
});
