// Reglas de métricas del dashboard (docs/SPEC.md §3, A-06 / B-04). Funciones puras: sin
// localStorage ni red, para poder probarlas y reutilizarlas con datos de la demo o de Postgres.
import type { RangeKey, Transaction, TxMethod } from "./demo";
import { isReversal, netContribution } from "./netting.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WINDOW_MS: Record<RangeKey, number> = { dia: DAY, semana: 7 * DAY, mes: 30 * DAY, anio: 365 * DAY };
// Colombia (America/Bogota) es UTC−5 todo el año, sin horario de verano.
const BOGOTA_OFFSET_MS = -5 * HOUR;
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const pad = (n: number) => String(n).padStart(2, "0");
const bogota = (ms: number) => new Date(ms + BOGOTA_OFFSET_MS); // leer con getUTC*

/** Ventana móvil [ahora − N, ahora): inicio inclusivo, fin exclusivo, con un único corte `now`. */
export function filterByRange(txs: Transaction[], range: RangeKey, now: Date = new Date()): Transaction[] {
  const end = now.getTime();
  const start = end - WINDOW_MS[range];
  return txs.filter((t) => {
    const ms = Date.parse(t.date);
    return ms >= start && ms < end;
  });
}

/**
 * KPIs del periodo (A-06, B-25). Ingresos = recibidas aprobadas (bruto); Comisiones y retenciones = lo
 * que Mercado Pago descontó de ellas; Reembolsos = reembolsos y contracargos del periodo (restan en la
 * fecha del reverso, aunque el cobro sea de otro periodo); Neto = Ingresos − Enviado − Comisiones −
 * Retenciones − Reembolsos, conserva el signo y coincide con la suma de `netContribution` de las filas.
 * Sin comisiones ni reversos (cuenta demo) los resultados son los de siempre.
 */
export function summarize(txs: Transaction[]) {
  const reversals = txs.filter(isReversal);
  const charges = txs.filter((t) => !isReversal(t)); // `count`, aprobación y ticket cuentan cobros y envíos, no reversos
  const ok = charges.filter((t) => t.status === "aprobada");
  const received = ok.filter((t) => t.type === "recibida");
  const inflow = received.reduce((a, t) => a + t.amount, 0);
  const outflow = ok.filter((t) => t.type === "enviada").reduce((a, t) => a + t.amount, 0);
  const fees = received.reduce((a, t) => a + (t.fee ?? 0), 0);
  const withholdings = received.reduce((a, t) => a + (t.withholding ?? 0), 0);
  const reversed = reversals.reduce((a, t) => a + t.amount, 0);
  return {
    inflow,
    outflow,
    fees,
    withholdings,
    reversed,
    net: inflow - outflow - fees - withholdings - reversed, // conserva el signo
    count: charges.length,
    approval: charges.length ? (ok.length / charges.length) * 100 : 0,
    ticket: received.length ? inflow / received.length : 0,
  };
}

/** Neto de un conjunto de filas sumando lo que aporta cada una: debe ser igual a `summarize(txs).net`. */
export function sumNet(txs: Transaction[]): number {
  return txs.reduce((a, t) => a + netContribution(t), 0);
}

function bucketKey(ms: number, range: RangeKey): string {
  const d = bogota(ms);
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (range === "dia") return `${day} ${pad(Math.floor(d.getUTCHours() / 2) * 2)}`;
  if (range === "anio") return day.slice(0, 7);
  return day;
}

function bucketLabel(key: string, range: RangeKey, nowMs: number): string {
  const [date, hour] = key.split(" ");
  const [y, m, d] = date.split("-").map(Number);
  if (range === "dia") {
    const today = bucketKey(nowMs, "semana");
    return `${date === today ? "" : "ayer "}${hour}:00`;
  }
  if (range === "anio") return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
  return `${d} ${MONTHS[m - 1]}`;
}

/**
 * Área de ingresos: suma de las recibidas aprobadas por bucket (2 h para Día, fecha para
 * Semana/Mes, mes calendario para Año; todo en hora de Bogotá). Recibe las transacciones YA
 * filtradas por el rango, así que su total coincide con el KPI Ingresos. Los buckets de los
 * extremos pueden ser parciales y cada movimiento cae en exactamente uno.
 */
export function groupForChart(txs: Transaction[], range: RangeKey, now: Date = new Date()) {
  const end = now.getTime();
  const start = end - WINDOW_MS[range];
  const totals = new Map<string, number>();
  const step = range === "dia" ? HOUR : 12 * HOUR;
  for (let t = start; t < end; t += step) totals.set(bucketKey(t, range), 0);
  totals.set(bucketKey(end - 1, range), totals.get(bucketKey(end - 1, range)) ?? 0);

  for (const t of txs) {
    if (t.status !== "aprobada" || t.type !== "recibida") continue;
    const key = bucketKey(Date.parse(t.date), range);
    totals.set(key, (totals.get(key) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, total]) => ({ key, label: bucketLabel(key, range, end), total }));
}

/** Donut por método: aprobadas de ambas direcciones (el total es Ingresos + Enviado). */
export function byMethod(txs: Transaction[]) {
  const ok = txs.filter((t) => t.status === "aprobada");
  const methods: TxMethod[] = ["Tarjeta", "PSE", "Nequi", "Bre-B", "Link"];
  return methods.map((name) => {
    const rows = ok.filter((t) => t.method === name);
    return { name, value: rows.reduce((a, t) => a + t.amount, 0), count: rows.length };
  });
}
