// Formatos es-CO. Los `Intl.*` se crean una sola vez (son caros) y las fechas se muestran SIEMPRE
// en America/Bogota: igual que el agrupamiento de los KPIs (metrics.ts), sin depender de la zona
// del navegador o del servidor.

const TZ = "America/Bogota";

const COP = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat("es-CO");
const SHORT = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const LONG = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });

const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_SHORT = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short" });
const TIME = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/** «2026-12-08»: día calendario en America/Bogota (sirve para agrupar). */
export function dayKey(iso: string | Date): string {
  return DAY_KEY.format(new Date(iso));
}

/** «Hoy», «Ayer» o «6 de dic», según el día en Bogotá frente a `now`. */
export function dayLabel(iso: string | Date, now: Date = new Date()): string {
  const k = dayKey(iso);
  if (k === dayKey(now)) return "Hoy";
  if (k === dayKey(new Date(now.getTime() - 24 * 3_600_000))) return "Ayer";
  return DAY_SHORT.format(new Date(iso));
}

/** «02:17 p. m.» en hora de Bogotá. */
export function timeOnly(iso: string | Date): string {
  return TIME.format(new Date(iso));
}

export function cop(n: number): string {
  return COP.format(n);
}

export function num(n: number): string {
  return NUM.format(Math.round(n));
}

const PCT_CACHE = new Map<number, Intl.NumberFormat>();

/** `n` ya viene en escala 0–100 (p. ej. 88.1) → «88,1 %» (es-CO, con espacio de no separación). */
export function pct(n: number, digits = 1): string {
  let f = PCT_CACHE.get(digits);
  if (!f) {
    f = new Intl.NumberFormat("es-CO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    PCT_CACHE.set(digits, f);
  }
  return `${f.format(n)}\u00A0%`;
}

const NBSP = "\u00A0";
const ONE_DECIMAL = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Abreviado para ejes de gráficos: «6,0 M», «450 mil», «0». No depende de `notation: "compact"` del navegador. */
export function copCompact(n: number): string {
  if (!Number.isFinite(n) || Math.round(n) === 0) return "0";
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1_000_000_000) return `${sign}${ONE_DECIMAL.format(a / 1_000_000_000)}${NBSP}mil${NBSP}M`;
  if (a >= 1_000_000) return `${sign}${ONE_DECIMAL.format(a / 1_000_000)}${NBSP}M`;
  if (a >= 1_000) {
    const k = a / 1_000;
    return `${sign}${k < 10 && !Number.isInteger(k) ? ONE_DECIMAL.format(k) : String(Math.round(k))}${NBSP}mil`;
  }
  return `${sign}${Math.round(a)}`;
}

/** «5 dic, 03:14 p. m.» */
export function shortDate(iso: string | Date): string {
  return SHORT.format(new Date(iso));
}

/** «5 dic 2026» */
export function dayDate(iso: string | Date): string {
  return DAY.format(new Date(iso));
}

/** «sábado, 5 de diciembre de 2026» */
export function longDate(iso: string | Date): string {
  return LONG.format(new Date(iso));
}
