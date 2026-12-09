import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AMOUNT_MIN, buildSchedule, dueAt, monthlyEquivalent, nextChargeAfter, parseCop, parseLinkInput, summarizeTerms,
} from "../../src/lib/links/model.ts";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

test("parseCop acepta pesos escritos como una persona y rechaza lo ambiguo", () => {
  assert.equal(parseCop("50000"), 50000);
  assert.equal(parseCop("50.000"), 50000);
  assert.equal(parseCop("$ 1.500.000"), 1500000);
  assert.equal(parseCop("1,500,000"), 1500000);
  for (const bad of ["", "abc", "1.5", "50,5", "1.50.000", "-5000", "1e6", "5 0000x"]) assert.equal(parseCop(bad), null, bad);
  assert.equal(parseCop(undefined), null);
});

test("parseLinkInput valida y normaliza", () => {
  const ok = parseLinkInput(form({ title: "  Plan   mensual ", description: " hola\r\nmundo ", amount: "50.000", frequency: "mensual", duration: "fixed", installments: "6" }));
  assert.ok(ok.ok);
  assert.deepEqual(ok.value, { title: "Plan mensual", description: "hola\nmundo", amountCop: 50000, frequency: "mensual", installments: 6 });

  const open = parseLinkInput(form({ title: "X", amount: "1600", frequency: "anual", duration: "open", installments: "999" }));
  assert.ok(open.ok);
  assert.equal(open.value.installments, null); // «hasta que cancele» ignora el número
  assert.equal(open.value.description, null);
});

test("monto mínimo por cuota: 1.599 inválido, 1.600 válido", () => {
  assert.equal(AMOUNT_MIN, 1_600);
  assert.ok(!parseLinkInput(form({ title: "X", amount: "1599", frequency: "mensual", duration: "open" })).ok);
  assert.ok(parseLinkInput(form({ title: "X", amount: "1600", frequency: "mensual", duration: "open" })).ok);
});

test("parseLinkInput reporta cada campo inválido", () => {
  const bad = parseLinkInput(form({ title: "", amount: "1.599", frequency: "diaria", duration: "fixed", installments: "121" }));
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["amount", "frequency", "installments", "title"]);
  assert.ok(!parseLinkInput(form({ title: "X", amount: "20.000.001", frequency: "mensual", duration: "open" })).ok);
  assert.ok(!parseLinkInput(form({ title: "X", amount: "5000", frequency: "mensual", duration: "fixed", installments: "0" })).ok);
  assert.ok(!parseLinkInput(form({ title: "a".repeat(81), amount: "5000", frequency: "mensual", duration: "open" })).ok);
  assert.ok(!parseLinkInput(form({ title: "X", description: "a".repeat(501), amount: "5000", frequency: "mensual", duration: "open" })).ok);
  assert.ok(!parseLinkInput(form({ title: "con\u0007control", amount: "5000", frequency: "mensual", duration: "open" })).ok);
});

test("summarizeTerms calcula total y duración", () => {
  const m = summarizeTerms({ amountCop: 50000, frequency: "mensual", installments: 6 });
  assert.deepEqual(m, { cadence: "cada mes", chargesLabel: "6 cuotas", totalCop: 300000, durationLabel: "6 meses" });
  assert.equal(summarizeTerms({ amountCop: 100000, frequency: "bimestral", installments: 3 }).durationLabel, "6 meses");
  assert.equal(summarizeTerms({ amountCop: 100000, frequency: "semanal", installments: 1 }).chargesLabel, "1 cuota (pago único)");
  assert.equal(summarizeTerms({ amountCop: 100000, frequency: "anual", installments: 1 }).durationLabel, "1 año");
  const open = summarizeTerms({ amountCop: 100000, frequency: "mensual", installments: null });
  assert.equal(open.totalCop, null);
  assert.equal(open.durationLabel, "Hasta que canceles");
});

test("monthlyEquivalent normaliza a un mes", () => {
  assert.equal(monthlyEquivalent({ amountCop: 50000, frequency: "mensual" }), 50000);
  assert.equal(monthlyEquivalent({ amountCop: 300000, frequency: "trimestral" }), 100000);
  assert.equal(monthlyEquivalent({ amountCop: 1200000, frequency: "anual" }), 100000);
});

test("dueAt: meses sin deriva y en hora de Bogotá", () => {
  const start = new Date("2026-01-31T15:00:00Z"); // 31 ene 10:00 Bogotá
  assert.equal(dueAt(start, "mensual", 0).toISOString(), "2026-01-31T15:00:00.000Z");
  assert.equal(dueAt(start, "mensual", 1).toISOString(), "2026-02-28T15:00:00.000Z"); // febrero corto
  assert.equal(dueAt(start, "mensual", 2).toISOString(), "2026-03-31T15:00:00.000Z"); // vuelve al 31, sin deriva
  assert.equal(dueAt(new Date("2028-01-31T15:00:00Z"), "mensual", 1).toISOString(), "2028-02-29T15:00:00.000Z"); // bisiesto
  assert.equal(dueAt(start, "anual", 1).toISOString(), "2027-01-31T15:00:00.000Z");
  assert.equal(dueAt(start, "trimestral", 3).toISOString(), "2026-10-31T15:00:00.000Z");
  // 30 ene 23:30 Bogotá (= 31 ene 04:30 UTC) + 1 mes = 28 feb 23:30 Bogotá (= 1 mar 04:30 UTC), no 1 mar Bogotá
  assert.equal(dueAt(new Date("2026-01-31T04:30:00Z"), "mensual", 1).toISOString(), "2026-03-01T04:30:00.000Z");
  assert.equal(dueAt(new Date("2026-12-31T15:00:00Z"), "mensual", 2).toISOString(), "2027-02-28T15:00:00.000Z"); // cruce de año
});

test("dueAt: semanal y quincenal son días exactos", () => {
  const start = new Date("2026-12-06T15:00:00Z");
  assert.equal(dueAt(start, "semanal", 2).toISOString(), "2026-12-20T15:00:00.000Z");
  assert.equal(dueAt(start, "quincenal", 1).toISOString(), "2026-12-21T15:00:00.000Z");
});

test("buildSchedule y nextChargeAfter", () => {
  const start = new Date("2026-12-06T15:00:00Z");
  const s = buildSchedule(start, { frequency: "mensual", installments: 3 }, 1);
  assert.deepEqual(s.map((i) => i.state), ["pagada", "proxima", "programada"]);
  assert.equal(s[2].dueAt.toISOString(), "2027-02-06T15:00:00.000Z");
  const open = buildSchedule(start, { frequency: "mensual", installments: null }, 2, 4);
  assert.equal(open.length, 6); // las pagadas más el horizonte
  assert.equal(open[2].state, "proxima");
  assert.equal(nextChargeAfter(start, { frequency: "mensual", installments: 3 }, 3), null);
  assert.equal(nextChargeAfter(start, { frequency: "mensual", installments: 3 }, 1)?.toISOString(), "2027-01-06T15:00:00.000Z");
  assert.equal(nextChargeAfter(start, { frequency: "mensual", installments: null }, 500) !== null, true);
});
