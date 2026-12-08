import assert from "node:assert/strict";
import { test } from "node:test";
import { cop, copCompact, dayDate, dayKey, dayLabel, timeOnly, longDate, num, pct, shortDate } from "../../src/lib/format.ts";

test("las fechas se muestran en hora de Bogotá sin importar la zona del equipo", () => {
  // 2026-12-06 03:00 UTC = 5 dic 22:00 en Bogotá
  const iso = "2026-12-06T03:00:00Z";
  assert.match(dayDate(iso), /^5 de dic\.? de 2026$/);
  assert.match(longDate(iso), /5 de diciembre de 2026/);
  assert.match(shortDate(iso), /^5 de dic\.?, 10:00/);
  // 2026-12-06 05:30 UTC = 6 dic 00:30 en Bogotá (cruce de medianoche)
  assert.match(dayDate("2026-12-06T05:30:00Z"), /^6 de dic/);
});

test("montos en COP sin decimales y con separador de miles es-CO", () => {
  assert.match(cop(1_500_000), /1\.500\.000/);
  assert.ok(!cop(1_500_000).includes(","));
  assert.equal(num(1234567.4), "1.234.567");
});

test("pct() usa formato es-CO con coma decimal y espacio antes de %", () => {
  assert.equal(pct(88.12), "88,1\u00A0%");
  assert.equal(pct(0), "0,0\u00A0%");
  assert.equal(pct(100), "100,0\u00A0%");
  assert.equal(pct(33.333, 0), "33\u00A0%");
});

test("copCompact() abrevia ejes de gráficos en es-CO", () => {
  assert.equal(copCompact(0), "0");
  assert.equal(copCompact(450_000), "450\u00A0mil");
  assert.equal(copCompact(1_500), "1,5\u00A0mil");
  assert.equal(copCompact(6_000_000), "6,0\u00A0M");
  assert.equal(copCompact(-2_550_000), "-2,6\u00A0M");
  assert.equal(copCompact(80_821_900), "80,8\u00A0M");
  assert.equal(copCompact(1_200_000_000), "1,2\u00A0mil\u00A0M");
  assert.equal(copCompact(500), "500");
});

test("dayKey, dayLabel y timeOnly usan el día de Bogotá (cruce de medianoche a las 05:00 UTC)", () => {
  assert.equal(dayKey("2026-12-08T04:59:00Z"), "2026-12-07");
  assert.equal(dayKey("2026-12-08T05:00:00Z"), "2026-12-08");
  const now = new Date("2026-12-08T18:00:00Z"); // 8 dic 13:00 en Bogotá
  assert.equal(dayLabel("2026-12-08T05:00:00Z", now), "Hoy");
  assert.equal(dayLabel("2026-12-08T04:59:00Z", now), "Ayer");
  assert.match(dayLabel("2026-12-06T15:00:00Z", now), /^6 de dic\.?$/);
  assert.equal(timeOnly("2026-12-08T19:17:00Z").replace(/\s/g, " "), "02:17 p. m.");
});
