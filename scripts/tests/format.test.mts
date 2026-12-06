import assert from "node:assert/strict";
import { test } from "node:test";
import { cop, dayDate, longDate, num, shortDate } from "../../src/lib/format.ts";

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
