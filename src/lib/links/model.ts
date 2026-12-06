// Modelo de los links de suscripción (docs/SPEC.md B-08 a B-10). Funciones puras, sin red ni DOM:
// las usan el formulario (vista previa), el servidor (autoridad) y las pruebas. Las mismas reglas
// viven como restricciones en Postgres (supabase/migrations/…_payment_links_subscriptions.sql).

export type Frequency =
  | "semanal" | "quincenal" | "mensual" | "bimestral" | "trimestral" | "semestral" | "anual";

export type LinkStatus = "activo" | "pausado" | "archivado";

interface FrequencyInfo {
  label: string;
  /** "cada mes", "cada 3 meses"… para frases como «$50.000 cada mes». */
  every: string;
  /** Pasos entre cuotas. Los meses respetan el último día del mes; los días son exactos. */
  step: { days: number } | { months: number };
  /** Unidad para expresar la duración total y cuántas unidades dura cada cuota. */
  period: { singular: string; plural: string; perCharge: number };
  /** Aproximación a meses para estimar el ingreso mensual recurrente (MRR). */
  monthsPerCharge: number;
}

export const FREQUENCIES: Record<Frequency, FrequencyInfo> = {
  semanal:    { label: "Semanal",    every: "cada semana",    step: { days: 7 },    period: { singular: "semana", plural: "semanas", perCharge: 1 }, monthsPerCharge: 7 / 30.4375 },
  quincenal:  { label: "Quincenal",  every: "cada 15 días",   step: { days: 15 },   period: { singular: "quincena", plural: "quincenas", perCharge: 1 }, monthsPerCharge: 15 / 30.4375 },
  mensual:    { label: "Mensual",    every: "cada mes",       step: { months: 1 },  period: { singular: "mes", plural: "meses", perCharge: 1 }, monthsPerCharge: 1 },
  bimestral:  { label: "Bimestral",  every: "cada 2 meses",   step: { months: 2 },  period: { singular: "mes", plural: "meses", perCharge: 2 }, monthsPerCharge: 2 },
  trimestral: { label: "Trimestral", every: "cada 3 meses",   step: { months: 3 },  period: { singular: "mes", plural: "meses", perCharge: 3 }, monthsPerCharge: 3 },
  semestral:  { label: "Semestral",  every: "cada 6 meses",   step: { months: 6 },  period: { singular: "mes", plural: "meses", perCharge: 6 }, monthsPerCharge: 6 },
  anual:      { label: "Anual",      every: "cada año",       step: { months: 12 }, period: { singular: "año", plural: "años", perCharge: 1 }, monthsPerCharge: 12 },
};
export const FREQUENCY_KEYS = Object.keys(FREQUENCIES) as Frequency[];

export const AMOUNT_MIN = 1_500;
export const AMOUNT_MAX = 20_000_000;
export const INSTALLMENTS_MAX = 120;
export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 500;

export interface LinkTerms {
  amountCop: number;
  frequency: Frequency;
  /** null = hasta que el pagador cancele. */
  installments: number | null;
}

export function isFrequency(v: unknown): v is Frequency {
  return typeof v === "string" && Object.hasOwn(FREQUENCIES, v);
}

// ---------- Resumen de condiciones (lo que ve el pagador y la vista previa) ----------

export interface TermsSummary {
  /** «cada mes» */
  cadence: string;
  /** «6 cuotas» / «Sin fecha de fin» */
  chargesLabel: string;
  /** Total comprometido, o null si no hay número de cobros. */
  totalCop: number | null;
  /** «6 meses» / «Hasta que canceles» */
  durationLabel: string;
}

export function summarizeTerms(t: LinkTerms): TermsSummary {
  const f = FREQUENCIES[t.frequency];
  if (t.installments === null) {
    return { cadence: f.every, chargesLabel: "Sin fecha de fin", totalCop: null, durationLabel: "Hasta que canceles" };
  }
  const n = t.installments;
  const units = n * f.period.perCharge;
  return {
    cadence: f.every,
    chargesLabel: n === 1 ? "1 cuota (pago único)" : `${n} cuotas`,
    totalCop: t.amountCop * n,
    durationLabel: `${units} ${units === 1 ? f.period.singular : f.period.plural}`,
  };
}

/** Ingreso mensual recurrente estimado de una suscripción activa (para el resumen del comercio). */
export function monthlyEquivalent(t: Pick<LinkTerms, "amountCop" | "frequency">): number {
  return Math.round(t.amountCop / FREQUENCIES[t.frequency].monthsPerCharge);
}

// ---------- Calendario de cobros ----------

const HOUR = 3_600_000;
const BOGOTA_OFFSET_MS = -5 * HOUR; // UTC−5 todo el año, sin horario de verano

function addMonthsBogota(start: Date, months: number): Date {
  const w = new Date(start.getTime() + BOGOTA_OFFSET_MS); // leer con getUTC*
  const total = w.getUTCMonth() + months;
  const year = w.getUTCFullYear() + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const out = Date.UTC(
    year, month, Math.min(w.getUTCDate(), lastDay),
    w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds(), w.getUTCMilliseconds(),
  );
  return new Date(out - BOGOTA_OFFSET_MS);
}

/**
 * Fecha de la cuota k (0 = la del alta). Siempre se calcula desde el inicio, no desde la cuota
 * anterior: así un alta el 31 de enero cobra el 28 de febrero y vuelve al 31 de marzo (sin deriva).
 */
export function dueAt(start: Date, frequency: Frequency, k: number): Date {
  const step = FREQUENCIES[frequency].step;
  if ("days" in step) return new Date(start.getTime() + k * step.days * 24 * HOUR);
  return addMonthsBogota(start, k * step.months);
}

export interface ScheduleItem {
  no: number;
  dueAt: Date;
  state: "pagada" | "proxima" | "programada";
}

/**
 * Calendario visible. Con número de cobros fijo, todas las cuotas; sin él, las próximas `horizon`.
 * `paid` = cuotas ya cobradas (la 1 se cobra al alta).
 */
export function buildSchedule(
  start: Date, t: Pick<LinkTerms, "frequency" | "installments">, paid: number, horizon = 6,
): ScheduleItem[] {
  const last = t.installments ?? paid + horizon;
  const items: ScheduleItem[] = [];
  for (let no = 1; no <= last; no++) {
    items.push({
      no,
      dueAt: dueAt(start, t.frequency, no - 1),
      state: no <= paid ? "pagada" : no === paid + 1 ? "proxima" : "programada",
    });
  }
  return items;
}

/** Próximo cobro tras haber cobrado `paid` cuotas (null si ya terminó). */
export function nextChargeAfter(start: Date, t: Pick<LinkTerms, "frequency" | "installments">, paid: number): Date | null {
  if (t.installments !== null && paid >= t.installments) return null;
  return dueAt(start, t.frequency, paid);
}

// ---------- Validación del formulario del comercio ----------

export interface LinkInput extends LinkTerms {
  title: string;
  description: string | null;
}
export type LinkFieldErrors = Partial<Record<"title" | "description" | "amount" | "frequency" | "installments", string>>;

const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const clean = (v: unknown) => (typeof v === "string" ? v : "").normalize("NFC").replace(/\s+/g, " ").trim();

/**
 * Monto en pesos tal como lo escribe una persona: «50000», «50.000», «$ 1.500.000». Sin decimales.
 * Devuelve null si no es un entero válido (no adivina separadores raros).
 */
export function parseCop(raw: unknown): number | null {
  const s = (typeof raw === "string" ? raw : "").replace(/[$\s]/g, "");
  if (!/^\d+$/.test(s) && !/^\d{1,3}([.,]\d{3})+$/.test(s)) return null;
  const n = Number(s.replace(/[.,]/g, ""));
  return Number.isSafeInteger(n) ? n : null;
}

export function parseLinkInput(form: FormData):
  | { ok: true; value: LinkInput }
  | { ok: false; errors: LinkFieldErrors } {
  const errors: LinkFieldErrors = {};

  const title = clean(form.get("title"));
  if (!title) errors.title = "Escribe qué estás cobrando.";
  else if (title.length > TITLE_MAX || CONTROL_RE.test(title)) errors.title = `Máximo ${TITLE_MAX} caracteres.`;

  // La descripción conserva saltos de línea; solo se recortan los extremos.
  const rawDesc = typeof form.get("description") === "string" ? (form.get("description") as string) : "";
  const description = rawDesc.normalize("NFC").replace(/\r\n/g, "\n").trim();
  if (description.length > DESCRIPTION_MAX || CONTROL_RE.test(description))
    errors.description = `Máximo ${DESCRIPTION_MAX} caracteres.`;

  const amountCop = parseCop(form.get("amount"));
  if (amountCop === null) errors.amount = "Ingresa un valor en pesos, sin decimales (ej. 50.000).";
  else if (amountCop < AMOUNT_MIN) errors.amount = `El mínimo por cuota es $${AMOUNT_MIN.toLocaleString("es-CO")}.`;
  else if (amountCop > AMOUNT_MAX) errors.amount = `El máximo por cuota es $${AMOUNT_MAX.toLocaleString("es-CO")}.`;

  const frequency = form.get("frequency");
  if (!isFrequency(frequency)) errors.frequency = "Elige cada cuánto se cobra.";

  let installments: number | null = null;
  if (form.get("duration") === "fixed") {
    const raw = clean(form.get("installments"));
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > INSTALLMENTS_MAX)
      errors.installments = `Ingresa un número de cobros entre 1 y ${INSTALLMENTS_MAX}.`;
    else installments = n;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title, description: description || null,
      amountCop: amountCop!, frequency: frequency as Frequency, installments,
    },
  };
}
