import { dueAt, isFrequency, type Frequency } from "../links/model.ts";
import type {
  ChargeResult, PaymentProvider, StartSubscriptionInput, StartSubscriptionResult,
} from "./provider.ts";

// Adaptador de Mercado Pago (suscripciones sin plan: POST /preapproval). Contrato observado en el
// sandbox de Colombia (9 dic 2026):
//  * Crear con `card_token_id` y `status: "authorized"` cobra la cuota 1 en el acto.
//  * Mercado Pago lleva el calendario de las cuotas siguientes: Lotus no las cobra.
//  * `end_date` es inclusivo: para N cuotas se fija en inicio + (N−1) períodos + 1 día.
//  * El primer pago se consulta por `external_reference` (trae comisión y retenciones en `charges_details`).
//  * Cada suscripción lleva su propia `notification_url` (<NEXT_PUBLIC_SITE_URL>/api/webhooks/mercadopago).
//    Motivo: el panel de la aplicación «Lotus Sandbox» solo admite el modo productivo y el historial de
//    avisos quedó vacío con usuarios de prueba; la URL por objeto no depende del panel. La documentación
//    dice que la URL fijada al crear un objeto tiene prioridad sobre la del panel; solo se envía si
//    NEXT_PUBLIC_SITE_URL es https (si no, se omite y sigue valiendo el aviso del panel). La firma
//    (`x-signature`) se valida igual en la ruta: sin firma válida el aviso sigue dando 401.
// Reglas: el token de acceso nunca sale del servidor; no se registran tokens, tarjetas ni cuerpos de
// respuesta (traen datos personales); un rechazo del pagador es un resultado, un fallo técnico lanza.

const API = "https://api.mercadopago.com";
const REASON_MAX = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000; // Colombia no tiene horario de verano: UTC−5 fijo.

const FREQUENCY_MAP: Record<Frequency, { frequency: number; frequency_type: "days" | "months" }> = {
  semanal: { frequency: 7, frequency_type: "days" },
  quincenal: { frequency: 15, frequency_type: "days" },
  mensual: { frequency: 1, frequency_type: "months" },
  bimestral: { frequency: 2, frequency_type: "months" },
  trimestral: { frequency: 3, frequency_type: "months" },
  semestral: { frequency: 6, frequency_type: "months" },
  anual: { frequency: 12, frequency_type: "months" },
};

export interface MercadoPagoOptions {
  /** Lee el token en cada llamada (no al importar el módulo). */
  accessToken?: () => string | undefined;
  /** true por defecto en la beta: solo `MP_SANDBOX=false` lo apaga. */
  sandbox?: () => boolean;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  timeoutMs?: number;
  /** Adonde Mercado Pago devuelve al pagador (debe ser https). Por defecto el sitio de Lotus o el de Mercado Pago. */
  backUrl?: () => string;
  /** URL de avisos por suscripción (https). Por defecto sale de NEXT_PUBLIC_SITE_URL; `undefined` la omite. */
  notificationUrl?: () => string | undefined;
  /** Intentos para encontrar el primer pago tras crear la suscripción. */
  paymentLookupAttempts?: number;
  paymentLookupDelayMs?: number;
}

/** Fecha ISO con el offset de Bogotá (lo que espera `start_date` / `end_date`). */
export function bogotaIso(d: Date): string {
  return new Date(d.getTime() - BOGOTA_OFFSET_MS).toISOString().replace("Z", "-05:00");
}

/** `<sitio>/api/webhooks/mercadopago` sin barras dobles; `undefined` si el sitio falta o no es https. */
export function webhookUrlFromSite(site: string | undefined): string | undefined {
  const base = site?.trim().replace(/\/+$/, "");
  return base && base.startsWith("https://") && base.length > "https://".length ? `${base}/api/webhooks/mercadopago` : undefined;
}

/** Descripción de hasta 60 caracteres, sin cortar un par sustituto por la mitad. */
export function clampReason(raw: string | undefined): string {
  const base = (raw ?? "").replace(/\s+/g, " ").trim() || "Suscripción Lotus";
  if (base.length <= REASON_MAX) return base;
  let out = base.slice(0, REASON_MAX);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out.trimEnd();
}

/** Cuerpo `auto_recurring` para N cuotas (o sin fin con `installments = null`). */
export function autoRecurring(input: { amountCop: number; frequency: string; installments: number | null; start: Date }) {
  if (!isFrequency(input.frequency)) throw new Error("Frecuencia no soportada por Mercado Pago.");
  if (!Number.isSafeInteger(input.amountCop) || input.amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  const base = {
    ...FREQUENCY_MAP[input.frequency],
    start_date: bogotaIso(input.start),
  };
  const body: Record<string, unknown> = { ...base };
  if (input.installments !== null) {
    // Última cuota = inicio + (N−1) períodos; +1 día de margen porque `end_date` es inclusivo.
    const last = dueAt(input.start, input.frequency, input.installments - 1);
    body.end_date = bogotaIso(new Date(last.getTime() + DAY_MS));
  }
  body.transaction_amount = input.amountCop;
  body.currency_id = "COP";
  return body;
}

export interface MpPayment {
  id?: number | string;
  status?: string;
  status_detail?: string;
  charges_details?: { type?: string; amounts?: { original?: number; refunded?: number }; accounts?: { from?: string } }[];
  /** Fecha prevista en que el dinero queda disponible (`money_release_date`), ISO con zona. */
  money_release_date?: string | null;
  transaction_details?: { net_received_amount?: number };
}

/** true salvo `MP_SANDBOX=false`: la misma regla que usa el adaptador. No es un secreto. */
export function mpSandboxFromEnv(): boolean {
  return (process.env.MP_SANDBOX ?? "true").trim().toLowerCase() !== "false";
}

/**
 * Neto informado por la pasarela y fecha de disponibilidad del dinero. null en cada campo = no vino o no
 * es coherente (el neto debe ser un entero entre 0 y el monto; la fecha, una fecha válida). Nunca lanza.
 * Contrato: `money_release_date` y `transaction_details.net_received_amount` son los campos del pago de
 * Mercado Pago; el reporte de liberaciones confirma que la fecha existe y que la comisión incluye IVA. El IVA
 * no viene desglosado, así que no se lee: se deriva (src/lib/netting.ts).
 */
export function paymentSettlement(payment: MpPayment, amountCop: number): { mpNetCop: number | null; releaseAt: string | null } {
  const net = payment.transaction_details?.net_received_amount;
  const mpNetCop = typeof net === "number" && Number.isFinite(net) && net >= 0 && Math.round(net) <= amountCop
    ? Math.round(net) : null;
  const raw = payment.money_release_date;
  const ms = typeof raw === "string" ? Date.parse(raw) : NaN;
  return { mpNetCop, releaseAt: Number.isFinite(ms) ? new Date(ms).toISOString() : null };
}

/** Comisión y retenciones que pagó el cobrador (Lotus) según `charges_details`. null = no vinieron. */
export function sumCharges(payment: MpPayment): { feeCop: number; withholdingCop: number } | null {
  const details = Array.isArray(payment.charges_details) ? payment.charges_details : [];
  let fee = 0;
  let tax = 0;
  let sawFee = false;
  for (const d of details) {
    if (d?.accounts?.from !== "collector") continue;
    const amount = Number(d.amounts?.original ?? 0);
    if (!Number.isFinite(amount) || amount < 0) continue;
    if (d.type === "fee") { fee += amount; sawFee = true; }
    else if (d.type === "tax") tax += amount;
  }
  return sawFee ? { feeCop: Math.round(fee), withholdingCop: Math.round(tax) } : null;
}

const CARD_REJECTED = "Tu tarjeta fue rechazada. Revisa los datos o prueba con otra tarjeta de crédito.";

/** Traduce un 400 de Mercado Pago a un mensaje para el pagador; null = no es un rechazo del pagador (fallo técnico). */
export function rejectionMessage(message: string, sandbox: boolean): string | null {
  const m = message.toLowerCase();
  if (m.includes("cc_val_") || m.includes("credit card validation has failed")) return CARD_REJECTED;
  if (m.includes("amount lower than")) return "El valor de la cuota es menor al mínimo que acepta Mercado Pago ($1.600).";
  if (m.includes("both payer and collector must be real or test users") || m.includes("payer is associated with a different site")) {
    return sandbox
      ? "Modo de prueba: usa el correo del comprador de prueba de Mercado Pago, no uno personal."
      : "Mercado Pago no aceptó este correo. Revisa que sea el de tu cuenta de Mercado Pago o prueba con otro.";
  }
  return null;
}

export class MpHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Mercado Pago respondió HTTP ${status}.`);
    this.name = "MpHttpError";
    this.status = status;
  }
}

type MpCall = (method: "GET" | "POST" | "PUT", path: string, body?: unknown, idempotencyKey?: string) => Promise<{ status: number; json: unknown }>;

/** Llamada HTTP a la API con el token de la cuenta de Lotus (se lee en cada llamada; nunca sale del servidor). */
function createMpCaller(o: { getToken: () => string | undefined; doFetch: typeof fetch; timeoutMs: number }): MpCall {
  return async (method, path, body, idempotencyKey) => {
    const token = o.getToken();
    if (!token) throw new Error("Falta MP_ACCESS_TOKEN en el servidor.");
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    if (idempotencyKey) headers["X-Idempotency-Key"] = idempotencyKey;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), o.timeoutMs);
    try {
      const res = await o.doFetch(`${API}${path}`, {
        method, headers, signal: ctl.signal, cache: "no-store",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let json: unknown = null;
      try { json = await res.json(); } catch { /* cuerpo vacío o no JSON */ }
      return { status: res.status, json };
    } finally {
      clearTimeout(timer);
    }
  };
}

// ---------- Lectura de recursos (webhooks y conciliación, MP-04) ----------
// Lotus solo cree lo que consulta a Mercado Pago con SU token: nunca el cuerpo del aviso.

export interface MpPaymentDetail extends MpPayment {
  transaction_amount?: number;
  currency_id?: string;
  external_reference?: string | null;
  date_approved?: string | null;
}
export interface MpPreapproval {
  id?: string;
  status?: string;
  external_reference?: string | null;
  next_payment_date?: string | null;
  auto_recurring?: { transaction_amount?: number; currency_id?: string };
}
export interface MpAuthorizedPayment {
  id?: number | string;
  preapproval_id?: string;
  date_created?: string;
  status?: string;
  transaction_amount?: number;
  currency_id?: string;
  payment?: { id?: number | string; status?: string } | null;
}

export interface MercadoPagoReader {
  /** null = no existe (404). Cualquier otro fallo lanza (el aviso queda en error y se reintenta). */
  getPayment(id: string): Promise<MpPaymentDetail | null>;
  getPreapproval(id: string): Promise<MpPreapproval | null>;
  getAuthorizedPayment(id: string): Promise<MpAuthorizedPayment | null>;
  /** Cuotas de una suscripción. */
  listAuthorizedPayments(preapprovalId: string): Promise<MpAuthorizedPayment[]>;
}

export function createMercadoPagoReader(opts: Pick<MercadoPagoOptions, "accessToken" | "fetch" | "timeoutMs"> = {}): MercadoPagoReader {
  const call = createMpCaller({
    getToken: opts.accessToken ?? (() => process.env.MP_ACCESS_TOKEN),
    doFetch: opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)),
    timeoutMs: opts.timeoutMs ?? 15_000,
  });
  async function get<T>(path: string): Promise<T | null> {
    const { status, json } = await call("GET", path);
    if (status === 404) return null;
    if (status !== 200 || !json || typeof json !== "object") throw new MpHttpError(status);
    return json as T;
  }
  const enc = encodeURIComponent;
  return {
    getPayment: (id) => get<MpPaymentDetail>(`/v1/payments/${enc(id)}`),
    getPreapproval: (id) => get<MpPreapproval>(`/preapproval/${enc(id)}`),
    getAuthorizedPayment: (id) => get<MpAuthorizedPayment>(`/authorized_payments/${enc(id)}`),
    async listAuthorizedPayments(preapprovalId) {
      const r = await get<{ results?: unknown }>(`/authorized_payments/search?${new URLSearchParams({ preapproval_id: preapprovalId })}`);
      return Array.isArray(r?.results) ? (r.results as MpAuthorizedPayment[]) : [];
    },
  };
}

export const mercadoPagoReader: MercadoPagoReader = createMercadoPagoReader();

export function createMercadoPagoProvider(opts: MercadoPagoOptions = {}): PaymentProvider {
  const getToken = opts.accessToken ?? (() => process.env.MP_ACCESS_TOKEN);
  const isSandbox = opts.sandbox ?? mpSandboxFromEnv;
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => new Date());
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const backUrl = opts.backUrl ?? (() => {
    const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    return site && site.startsWith("https://") ? site : "https://www.mercadopago.com.co";
  });
  const notificationUrl = opts.notificationUrl ?? (() => webhookUrlFromSite(process.env.NEXT_PUBLIC_SITE_URL));
  // En sandbox el primer pago aparece en /authorized_payments a los ~5 s y en /v1/payments/search a los ~9 s.
  const lookupAttempts = opts.paymentLookupAttempts ?? 8;
  const lookupDelay = opts.paymentLookupDelayMs ?? 1500;

  const call = createMpCaller({ getToken, doFetch, timeoutMs });

  async function findFirstPayment(preapprovalId: string, externalReference: string): Promise<MpPayment | null> {
    for (let i = 0; i < lookupAttempts; i++) {
      if (i > 0) await sleep(lookupDelay);
      try {
        // 1) La cuota autorizada aparece primero; trae el id del pago.
        const ap = await call("GET", `/authorized_payments/search?${new URLSearchParams({ preapproval_id: preapprovalId })}`);
        const apResults = ap.status === 200 && ap.json && typeof ap.json === "object" ? (ap.json as { results?: unknown }).results : null;
        const paymentId = Array.isArray(apResults) ? (apResults[0] as { payment?: { id?: number | string } } | undefined)?.payment?.id : undefined;
        if (paymentId !== undefined) {
          const p = await call("GET", `/v1/payments/${encodeURIComponent(String(paymentId))}`);
          if (p.status === 200 && p.json && typeof p.json === "object") return p.json as MpPayment;
        }
        // 2) Respaldo: búsqueda por referencia externa (se indexa unos segundos después).
        const q = new URLSearchParams({ external_reference: externalReference, sort: "date_created", criteria: "desc" });
        const { status, json } = await call("GET", `/v1/payments/search?${q}`);
        const results = status === 200 && json && typeof json === "object" ? (json as { results?: unknown }).results : null;
        if (Array.isArray(results) && results.length > 0) return results[0] as MpPayment;
      } catch {
        // La suscripción ya existe: un fallo de lectura no puede perderla; se sigue como «pendiente».
      }
    }
    return null;
  }

  const provider: PaymentProvider = {
    id: "mercadopago",
    label: "Mercado Pago",
    get sandbox() { return isSandbox(); },
    supportsSimulation: false,
    managesSchedule: true,

    async startSubscription(input: StartSubscriptionInput): Promise<StartSubscriptionResult> {
      if (!input.cardToken) throw new Error("Falta el token de la tarjeta.");
      if (!input.externalReference) throw new Error("Falta la referencia externa.");
      // Mercado Pago rechaza un start_date en el pasado («cannot be a past date»): mínimo ahora + 60 s.
      // La cuota 1 se cobra igual al crear la suscripción.
      const start = new Date(Math.max((input.startDate ?? now()).getTime(), now().getTime() + 60_000));
      const notifyUrl = notificationUrl();
      const body = {
        reason: clampReason(input.reason),
        external_reference: input.externalReference,
        payer_email: input.payer.email,
        back_url: backUrl(),
        ...(notifyUrl ? { notification_url: notifyUrl } : {}),
        card_token_id: input.cardToken,
        status: "authorized",
        auto_recurring: autoRecurring({ amountCop: input.amountCop, frequency: input.frequency, installments: input.installments, start }),
      };

      const { status, json } = await call("POST", "/preapproval", body, input.idempotencyKey);

      if (status === 400) {
        const message = json && typeof json === "object" && typeof (json as { message?: unknown }).message === "string"
          ? (json as { message: string }).message : "";
        const reason = rejectionMessage(message, isSandbox());
        if (reason) return { status: "rejected", reason };
        throw new MpHttpError(status); // 400 inesperado: error nuestro, no del pagador
      }
      if (status !== 200 && status !== 201) throw new MpHttpError(status); // 401, 5xx…

      const sub = (json ?? {}) as {
        id?: string; status?: string;
        summarized?: { charged_quantity?: number };
      };
      if (!sub.id) throw new Error("Mercado Pago no devolvió el id de la suscripción.");
      if (sub.status === "cancelled") return { status: "rejected", reason: CARD_REJECTED };
      if (sub.status !== "authorized" || Number(sub.summarized?.charged_quantity ?? 0) < 1) {
        return { status: "pending", providerRef: sub.id };
      }

      const payment = await findFirstPayment(sub.id, input.externalReference);
      if (!payment || payment.id === undefined) return { status: "pending", providerRef: sub.id };
      if (payment.status === "approved") {
        const real = sumCharges(payment);
        const settle = paymentSettlement(payment, input.amountCop);
        return {
          status: "approved", providerRef: sub.id, chargeRef: String(payment.id),
          ...(real ? { feeCop: real.feeCop, withholdingCop: real.withholdingCop } : {}),
          ...(settle.mpNetCop !== null ? { mpNetCop: settle.mpNetCop } : {}),
          ...(settle.releaseAt ? { releaseAt: settle.releaseAt } : {}),
        };
      }
      if (payment.status === "rejected" || payment.status === "cancelled") {
        await provider.cancelSubscription(sub.id).catch(() => {}); // la suscripción nació sin primer pago: se detiene
        return { status: "rejected", reason: CARD_REJECTED };
      }
      return { status: "pending", providerRef: sub.id }; // pending / in_process / authorized
    },

    async chargeInstallment(): Promise<ChargeResult> {
      throw new Error("No aplica: Mercado Pago cobra las cuotas siguientes por su cuenta.");
    },

    async cancelSubscription(providerRef: string): Promise<void> {
      const path = `/preapproval/${encodeURIComponent(providerRef)}`;
      const { status } = await call("PUT", path, { status: "cancelled" });
      if (status === 200) return;
      // Cancelar una suscripción ya cancelada responde 400 (observado en sandbox): idempotente si ya lo está.
      if (status === 400) {
        const current = await call("GET", path);
        if (current.status === 200 && (current.json as { status?: string } | null)?.status === "cancelled") return;
      }
      throw new MpHttpError(status);
    },
  };
  return provider;
}

export const mercadoPagoProvider: PaymentProvider = createMercadoPagoProvider();
