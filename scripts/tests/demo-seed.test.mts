import assert from "node:assert/strict";
import { test } from "node:test";
import { isStale, seedTransactionsFor, type DemoUser } from "../../src/lib/demo.ts";

const user: DemoUser = { id: "u_seed1234", email: "demo@lotus.co", name: "d", business: "b", passHash: "", createdAt: "" };
const HOUR = 3_600_000;

test("el seed usa horas de Bogotá (08:00–20:59) sin importar la zona del equipo", () => {
  const txs = seedTransactionsFor(user, new Date("2026-12-06T15:00:00Z"));
  for (const t of txs) {
    const h = new Date(Date.parse(t.date) - 5 * HOUR).getUTCHours();
    assert.ok(h >= 8 && h <= 20, `hora de Bogotá fuera de rango: ${t.date}`);
  }
});

test("el seed es determinista por correo y fecha base", () => {
  const now = new Date("2026-12-06T15:00:00Z");
  assert.deepEqual(seedTransactionsFor(user, now), seedTransactionsFor(user, now));
});

test("un dataset viejo se detecta para regenerarlo; uno al día no", () => {
  const base = new Date("2026-12-01T15:00:00Z");
  const txs = seedTransactionsFor(user, base);
  assert.equal(isStale(txs, new Date(base.getTime() + 12 * HOUR)), false);
  assert.equal(isStale(txs, new Date(base.getTime() + 5 * 24 * HOUR)), true);
  assert.equal(isStale([], base), true);
});
