// Formatos es-CO. Los `Intl.*` se crean una sola vez (son caros) y las fechas se muestran SIEMPRE
// en America/Bogota: igual que el agrupamiento de los KPIs (metrics.ts), sin depender de la zona
// del navegador o del servidor.

const TZ = "America/Bogota";

const COP = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat("es-CO");
const SHORT = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const LONG = new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function cop(n: number): string {
  return COP.format(n);
}

export function num(n: number): string {
  return NUM.format(Math.round(n));
}

export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits)}%`;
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
