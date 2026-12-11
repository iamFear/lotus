import assert from "node:assert/strict";
import { test } from "node:test";
import { buildReversal, chargeNet, checkReversal, hasBreakdown, isReversal, netContribution, reversalLabel, splitFeeVat } from "../../src/lib/netting.ts";
import { filterByRange, groupForChart, byMethod, summarize, sumNet } from "../../src/lib/metrics.ts";
import { inheritSandbox, toTransaction, type Row } from "../../src/lib/transactions.ts";
import { mpFeeEstimate } from "../../src/lib/payments/fees.ts";
import { seedTransactionsFor, type Transaction } from "../../src/lib/demo.ts";

const charge = (over: Partial<Transaction> = {}): Transaction => ({
  id: "c1", date: "2026-12-05T15:00:00.000Z", amount: 50_000, method: "Link", status: "aprobada", type: "recibida",
  customer: "Ana", description: "Plan · cuota 1/3", source: "provider", kind: "cobro", fee: 2_912, withholding: 957, sandbox: true, ...over,
});

test("IVA de la comisión: base + IVA suman la comisión al peso", () => {
  assert.deepEqual(splitFeeVat(2_912), { base: 2_447, vat: 465 });
  assert.deepEqual(splitFeeVat(0), { base: 0, vat: 0 });
  for (const fee of [1, 2, 59, 60, 119, 238, 2_910, 99_999, 1_234_567]) {
    const { base, vat } = splitFeeVat(fee);
    assert.equal(base + vat, fee);
    assert.ok(Math.abs(vat - (fee * 19) / 119) <= 0.5, `IVA de ${fee} se desvía más de medio peso`);
  }
  for (const bad of [-1, 1.5, NaN]) assert.throws(() => splitFeeVat(bad), RangeError);
});

test("la estimación de la vista previa (B-09) ya trae el IVA incluido: su IVA derivado es el 19 % de la base", () => {
  const est = mpFeeEstimate(50_000);
  const { base, vat } = splitFeeVat(est);
  assert.equal(est, 2_912);
  assert.ok(Math.abs(base - (50_000 * 0.03294 + 800)) <= 1);
  assert.ok(Math.abs(vat - base * 0.19) <= 1);
});

test("neto de un cobro = bruto − comisión base − IVA − retenciones, al peso", () => {
  const n = chargeNet(charge())!;
  assert.deepEqual(n, { gross: 50_000, feeBase: 2_447, feeVat: 465, lotusFee: 0, withholding: 957, net: 46_131 });
  assert.equal(n.gross - n.feeBase - n.feeVat - n.withholding, n.net);
  assert.equal(chargeNet(charge({ withholding: undefined }))!.net, 50_000 - 2_912);
  // Plan Gratis: fee guardado = Mercado Pago + Lotus (1 % = 500); el IVA solo se deriva de la parte de Mercado Pago.
  const g = chargeNet(charge({ fee: 2_912 + 500, lotusFee: 500 }))!;
  assert.deepEqual(g, { gross: 50_000, feeBase: 2_447, feeVat: 465, lotusFee: 500, withholding: 957, net: 46_131 - 500 });
  assert.equal(g.gross - g.feeBase - g.feeVat - g.lotusFee - g.withholding, g.net);
  assert.equal(chargeNet(charge({ fee: 100, lotusFee: 999 }))!.lotusFee, 100, "la comisión de Lotus nunca supera la total");
  // Sin comisión registrada (demo), con otra dirección o sin aprobar: no hay desglose.
  assert.equal(chargeNet(charge({ fee: undefined })), null);
  assert.equal(chargeNet(charge({ type: "enviada" })), null);
  assert.equal(chargeNet(charge({ status: "pendiente" })), null);
  assert.equal(hasBreakdown(charge({ kind: "reembolso" })), false);
});

test("contribución de cada fila al neto", () => {
  assert.equal(netContribution(charge()), 46_131);
  assert.equal(netContribution(charge({ status: "fallida" })), 0);
  assert.equal(netContribution(charge({ type: "enviada", fee: undefined, withholding: undefined })), -50_000);
  assert.equal(netContribution(charge({ fee: undefined, withholding: undefined })), 50_000, "demo: bruto");
  // La demo tiene filas con estado «reembolso» sin `kind`: no son reversos y no suman ni restan.
  assert.equal(netContribution(charge({ status: "reembolso", fee: undefined })), 0);
});

// ---------- reembolsos y contracargos ----------
test("reembolso total: el neto del periodo descuenta el monto y la comisión ya cobrada no se devuelve", () => {
  const orig = charge();
  const refund = buildReversal(orig, [], { kind: "reembolso", amount: 50_000 }, "r1", new Date("2026-12-06T12:00:00Z"));
  assert.equal(refund.parentId, "c1");
  assert.equal(refund.kind, "reembolso");
  assert.equal(refund.description, "Reembolso · Plan · cuota 1/3");
  assert.equal(refund.sandbox, true);
  assert.ok(isReversal(refund));
  const s = summarize([orig, refund]);
  assert.equal(s.inflow, 50_000);
  assert.equal(s.reversed, 50_000);
  assert.equal(s.net, 50_000 - 2_912 - 957 - 50_000, "quedan perdidas la comisión y las retenciones");
  assert.equal(s.net, sumNet([orig, refund]));
  assert.equal(s.count, 1, "el reverso no cuenta como transacción ni baja la aprobación");
  assert.equal(s.approval, 100);
  assert.equal(reversalLabel(refund, orig), "Reembolso");
});

test("reembolso parcial: solo se descuenta lo devuelto y varios parciales no superan el cobro", () => {
  const orig = charge();
  const r1 = buildReversal(orig, [], { kind: "reembolso", amount: 10_000 }, "r1", new Date("2026-12-06T12:00:00Z"));
  const r2 = buildReversal(orig, [{ kind: "reembolso", amount: 10_000 }], { kind: "reembolso", amount: 40_000 }, "r2", new Date("2026-12-07T12:00:00Z"));
  assert.equal(summarize([orig, r1]).net, 46_131 - 10_000);
  assert.equal(summarize([orig, r1, r2]).net, 46_131 - 50_000);
  assert.equal(reversalLabel(r1, orig), "Reembolso parcial");
  assert.throws(() => checkReversal(orig, [{ kind: "reembolso", amount: 10_000 }, { kind: "reembolso", amount: 40_000 }], { kind: "reembolso", amount: 1 }), /superar/);
  assert.throws(() => checkReversal(orig, [], { kind: "reembolso", amount: 50_001 }), /superar/);
});

test("contracargo: resta el monto completo, se etiqueta aparte y también cuenta contra reembolsos previos", () => {
  const orig = charge();
  const cb = buildReversal(orig, [], { kind: "contracargo", amount: 50_000 }, "cb1", new Date("2026-12-20T12:00:00Z"));
  assert.equal(cb.kind, "contracargo");
  assert.equal(cb.description, "Contracargo · Plan · cuota 1/3");
  assert.equal(reversalLabel(cb, orig), "Contracargo");
  assert.equal(summarize([orig, cb]).net, 46_131 - 50_000);
  assert.throws(() => checkReversal(orig, [{ kind: "reembolso", amount: 20_000 }], { kind: "contracargo", amount: 50_000 }), /superar/);
});

test("reversos inválidos: valor no entero o ≤ 0, tipo ajeno y cobro no revertible", () => {
  const orig = charge();
  for (const amount of [0, -5, 1.5, NaN]) assert.throws(() => checkReversal(orig, [], { kind: "reembolso", amount }), /entero positivo/);
  assert.throws(() => checkReversal(orig, [], { kind: "cobro" as never, amount: 1 }), /Tipo/);
  assert.throws(() => checkReversal(charge({ status: "fallida" }), [], { kind: "reembolso", amount: 1 }), /aprobado/);
  assert.throws(() => checkReversal(charge({ type: "enviada" }), [], { kind: "reembolso", amount: 1 }), /aprobado/);
  const refund = buildReversal(orig, [], { kind: "reembolso", amount: 1 }, "r", new Date());
  assert.throws(() => checkReversal(refund, [], { kind: "reembolso", amount: 1 }), /aprobado/, "no se revierte un reverso");
});

test("un reverso del periodo se descuenta aunque su cobro sea de un periodo anterior", () => {
  const now = new Date("2026-12-10T15:00:00Z");
  const old = charge({ id: "old", date: "2026-11-01T15:00:00Z" });
  const refund = buildReversal(old, [], { kind: "reembolso", amount: 20_000 }, "r", new Date("2026-12-08T15:00:00Z"));
  const f = filterByRange([old, refund], "mes", now);
  assert.deepEqual(f.map((t) => t.id), ["r"]);
  assert.equal(summarize(f).net, -20_000);
});

// ---------- periodos y coherencia KPI = tabla = gráficos ----------
test("KPI = suma de la tabla = suma del gráfico, con el mismo corte (inicio inclusivo, fin exclusivo)", () => {
  const now = new Date("2026-12-10T17:00:00Z");
  const day = 24 * 3_600_000;
  const start = new Date(now.getTime() - 7 * day).toISOString();
  const orig = charge({ id: "a", date: "2026-12-08T15:00:00Z" });
  const txs: Transaction[] = [
    orig,
    charge({ id: "b", date: start, amount: 120_000, fee: 7_000, withholding: 1_500, sandbox: false }), // justo en el inicio: entra
    charge({ id: "c", date: now.toISOString(), amount: 99_999, fee: 9_000 }), // justo en el fin: no entra
    charge({ id: "d", date: new Date(now.getTime() - 7 * day - 1).toISOString() }), // un ms antes del inicio: no entra
    charge({ id: "e", date: "2026-12-09T15:00:00Z", status: "fallida", fee: 0, withholding: 0 }),
    charge({ id: "f", date: "2026-12-09T16:00:00Z", status: "pendiente", fee: 0, withholding: 0 }),
    buildReversal(orig, [], { kind: "reembolso", amount: 15_000 }, "g", new Date("2026-12-09T18:00:00Z")),
    { ...charge({ id: "h", date: "2026-12-09T19:00:00Z", type: "enviada", amount: 5_000 }), fee: undefined, withholding: undefined },
  ];
  const rows = filterByRange(txs, "semana", now);
  assert.deepEqual(rows.map((t) => t.id).sort(), ["a", "b", "e", "f", "g", "h"]);
  const s = summarize(rows);
  assert.equal(s.inflow, 170_000);
  assert.equal(s.fees, 2_912 + 7_000);
  assert.equal(s.withholdings, 957 + 1_500);
  assert.equal(s.outflow, 5_000);
  assert.equal(s.reversed, 15_000);
  assert.equal(s.net, 170_000 - 9_912 - 2_457 - 5_000 - 15_000);
  assert.equal(s.net, sumNet(rows), "KPI Neto = suma de lo que aporta cada fila de la tabla");
  assert.equal(groupForChart(rows, "semana", now).reduce((a, b) => a + b.total, 0), s.inflow, "el área suma lo mismo que el KPI Ingresos");
  assert.equal(byMethod(rows).reduce((a, b) => a + b.value, 0), s.inflow + s.outflow);
  // Neto al peso de cada cobro: la suma de los netos individuales + enviado + reversos = neto del periodo.
  const perCharge = rows.map((t) => chargeNet(t)?.net ?? 0).reduce((a, b) => a + b, 0);
  assert.equal(perCharge - s.outflow - s.reversed, s.net);
});

test("la cuenta demo conserva sus KPIs: sin comisiones ni reversos el neto es ingresos − enviado", () => {
  const txs = seedTransactionsFor({ id: "u_test1234", email: "demo@lotus.co", name: "d", business: "b", passHash: "", createdAt: "" });
  const now = new Date();
  for (const r of ["dia", "semana", "mes", "anio"] as const) {
    const s = summarize(filterByRange(txs, r, now));
    assert.equal(s.fees, 0); assert.equal(s.withholdings, 0); assert.equal(s.reversed, 0);
    assert.equal(s.net, s.inflow - s.outflow);
    assert.equal(s.net, sumNet(filterByRange(txs, r, now)));
  }
});

// ---------- lectura desde Postgres ----------
const row = (over: Partial<Row> = {}): Row => ({
  id: "t1", occurred_at: "2026-12-05T15:00:00Z", amount_cop: 50_000, method: "Link", status: "aprobada", direction: "recibida",
  customer: "Ana", description: "Plan", source: "provider", kind: "cobro", parent_id: null,
  charge: { fee_cop: "2912", withholding_cop: 957, mp_net_cop: null, money_release_at: "2026-12-19T15:00:00Z", sandbox: true }, ...over,
});

test("toTransaction: bigint como texto, disponibilidad y sandbox; sin cargo no hay desglose; mock siempre es de prueba", () => {
  const t = toTransaction(row());
  assert.deepEqual({ fee: t.fee, wh: t.withholding, release: t.releaseAt, sb: t.sandbox, net: t.mpNet }, { fee: 2_912, wh: 957, release: "2026-12-19T15:00:00Z", sb: true, net: null });
  const bare = toTransaction(row({ charge: null, source: "demo", kind: undefined }));
  assert.equal(bare.fee, undefined); assert.equal(bare.kind, "cobro"); assert.equal(bare.sandbox, undefined);
  assert.equal(toTransaction(row({ charge: null, source: "mock" })).sandbox, true);
  const prod = toTransaction(row({ charge: { fee_cop: 1, withholding_cop: 0, mp_net_cop: 49_000, money_release_at: null, sandbox: false } }));
  assert.equal(prod.sandbox, false); assert.equal(prod.mpNet, 49_000); assert.equal(prod.releaseAt, null);
});

test("un reverso hereda «sandbox» de su cobro", () => {
  const parent = toTransaction(row());
  const child = toTransaction(row({ id: "t2", kind: "reembolso", parent_id: "t1", charge: null, status: "reembolso", direction: "enviada" }));
  assert.equal(child.sandbox, undefined);
  assert.equal(inheritSandbox([parent, child])[1].sandbox, true);
  const prodParent = toTransaction(row({ charge: { fee_cop: 1, withholding_cop: 0, mp_net_cop: null, money_release_at: null, sandbox: false } }));
  assert.equal(inheritSandbox([prodParent, child])[1].sandbox, undefined);
});
