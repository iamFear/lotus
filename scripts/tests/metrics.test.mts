import assert from "node:assert/strict";
// @ts-expect-error TS5097: Node (strip-types) exige la extensión .ts en el import
import { filterByRange, summarize, groupForChart, byMethod } from "../../src/lib/metrics.ts";
// @ts-expect-error TS5097: Node (strip-types) exige la extensión .ts en el import
import { seedTransactionsFor, type Transaction, type RangeKey } from "../../src/lib/demo.ts";

const now = new Date();
const txs = seedTransactionsFor({ id: "u_test1234", email: "demo@lotus.co", name: "d", business: "b", passHash: "", createdAt: "" });
assert.ok(txs.length > 1000);
for (const r of ["dia", "semana", "mes", "anio"] as RangeKey[]) {
  const f = filterByRange(txs, r, now);
  const s = summarize(f);
  const area = groupForChart(f, r, now);
  const sum = area.reduce((a, b) => a + b.total, 0);
  assert.equal(sum, s.inflow, `área != ingresos en ${r}`);
  const keys = area.map((a) => a.key);
  assert.equal(new Set(keys).size, keys.length, "buckets duplicados " + r);
  assert.deepEqual([...keys].sort(), keys, "buckets desordenados " + r);
  const m = byMethod(f).reduce((a, b) => a + b.value, 0);
  assert.equal(m, s.inflow + s.outflow, "donut != ingresos+enviado " + r);
  console.log(r.padEnd(6), "tx", String(f.length).padStart(4), "buckets", String(area.length).padStart(3), "ingresos", s.inflow, "neto", s.net);
}
// Cortes: inicio inclusivo, fin exclusivo
const mk = (iso: string): Transaction => ({ id: iso, date: iso, amount: 100, method: "PSE", status: "aprobada", type: "recibida", customer: "", description: "" });
const n = new Date("2026-12-04T17:00:00Z");
const start = new Date(n.getTime() - 24 * 3600_000).toISOString();
const f = filterByRange([mk(start), mk(n.toISOString()), mk("2026-12-04T16:59:59.999Z"), mk(new Date(n.getTime() - 24 * 3600_000 - 1).toISOString())], "dia", n);
assert.deepEqual(f.map((t) => t.date).sort(), [start, "2026-12-04T16:59:59.999Z"].sort());
// Bogotá: 03:00Z del 5 dic = 22:00 del 4 dic
const g = groupForChart([mk("2026-12-05T03:00:00Z")], "mes", new Date("2026-12-05T10:00:00Z"));
assert.equal(g.find((b) => b.total > 0)?.key, "2026-12-04");
// Neto negativo se conserva
assert.equal(summarize([{ ...mk("2026-12-04T10:00:00Z"), type: "enviada", amount: 500 }, mk("2026-12-04T10:00:00Z")]).net, -400);
// Vacío
assert.deepEqual(summarize([]), { inflow: 0, outflow: 0, net: 0, count: 0, approval: 0, ticket: 0 });
console.log("métricas OK");
