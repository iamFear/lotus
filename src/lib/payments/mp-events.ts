// Avisos (webhooks) y conciliación de Mercado Pago (MP-04, B-06, B-22, B-24). Lógica pura con puertos
// inyectados (almacén y lector de Mercado Pago): se prueba con node --experimental-strip-types sin red
// ni base de datos. La implementación con Supabase vive en mp-events-store.ts (solo servidor).
//
// Principios:
//  * La firma se valida ANTES de tocar nada (401 si falla).
//  * El aviso solo dice «algo cambió en el recurso X»: Lotus consulta X a Mercado Pago con su token y
//    solo cree esa respuesta. Monto, moneda y `external_reference` deben coincidir con la base.
//  * Exactamente una vez: clave única por aviso, reclamo atómico, y `lotus_record_provider_charge`
//    (idempotente por referencia del pago, cuota calculada dentro del bloqueo de la suscripción).
//  * Un fallo al consultar a Mercado Pago deja el aviso en `error` (se reintenta); un desacuerdo
//    (monto, referencia…) lo deja en `rechazado` con el motivo. Los motivos nunca llevan datos personales.
import { createHash } from "node:crypto";
import { parseExternalReference } from "../checkout/attempt.ts";
import { isFrequency, nextChargeAfter } from "../links/model.ts";
import { chargeBreakdown, type PlanId } from "./billing.ts";
import { MpHttpError, sumCharges } from "./mercadopago.ts";
import { mpSandboxFromEnv, paymentSettlement, type MercadoPagoReader, type MpPaymentDetail } from "./mercadopago.ts";
import { verifyMercadoPagoSignature } from "./mp-signature.ts";
import { safeLog } from "../security/log.ts";

export const PROVIDER = "mercadopago";
export const SUPPORTED_TOPICS = ["subscription_preapproval", "subscription_authorized_payment", "payment"] as const;
export const MAX_ATTEMPTS = 8;
/** Mientras el aviso sea más reciente que esto, «aún no existe en la base» se trata como error reintentable. */
export const GRACE_MS = 15 * 60 * 1000;

export interface SubscriptionRow {
  id: string;
  user_id: string;
  link_id: string;
  status: string;
  amount_cop: number;
  frequency: string;
  installments: number | null;
  charges_paid: number;
  started_at: string;
  provider: string;
  provider_ref: string | null;
}

export interface EventRow {
  id: string;
  topic: string;
  resource_id: string;
  status: string;
  attempts: number;
  received_at: string;
}

export type FinalStatus = "procesado" | "rechazado" | "error";
export interface Outcome {
  status: FinalStatus;
  /** Motivo corto y sin datos personales. */
  reason?: string;
  subscriptionId?: string | null;
  externalReference?: string | null;
  /** true = esta ejecución creó una cuota nueva. */
  charged?: boolean;
}

export type SyncState = "authorized" | "paused" | "cancelled" | "finished";

export interface EventStore {
  receive(e: { eventKey: string; topic: string; action: string | null; resourceId: string; requestId: string | null; payload: unknown }): Promise<{ id: string; isNew: boolean; status: string }>;
  /** Toma el aviso para procesarlo; null = lo tiene otro o ya terminó. */
  claim(id: string): Promise<EventRow | null>;
  finish(id: string, o: Outcome): Promise<void>;
  /** Avisos que hay que reintentar (error, perdidos sin procesar, bloqueos vencidos). */
  listRetryable(limit: number, now: Date): Promise<string[]>;
  subscriptionById(id: string): Promise<SubscriptionRow | null>;
  /** Suscripciones vivas de Mercado Pago para conciliar (las más atrasadas primero). */
  liveSubscriptions(limit: number): Promise<SubscriptionRow[]>;
  /** Referencias de pago ya registradas para la suscripción. */
  knownChargeRefs(subscriptionId: string): Promise<Set<string>>;
  recordCharge(a: {
    subscriptionId: string; providerRef: string; status: "aprobada" | "fallida";
    /** Comisión total guardada = Mercado Pago + Lotus (`lotusFeeCop`). */
    feeCop: number; lotusFeeCop: number; withholdingCop: number; paidAt: string | null; nextChargeAt: string | null;
  }): Promise<{ chargeId: string; created: boolean }>;
  syncState(subscriptionId: string, state: SyncState, nextChargeAt: string | null): Promise<boolean>;
  /** MP-05: neto informado, fecha de disponibilidad y marca de prueba de un cobro ya registrado. Idempotente. */
  setChargeDetails(a: { providerRef: string; mpNetCop: number | null; releaseAt: string | null; sandbox: boolean }): Promise<void>;
}

export interface Deps {
  store: EventStore;
  reader: MercadoPagoReader;
  now?: () => Date;
  graceMs?: number;
  /** true = sandbox de Mercado Pago. Por defecto sale de `MP_SANDBOX`. */
  sandbox?: () => boolean;
  /**
   * B-26: se llama cuando esta ejecución registró la PRIMERA cuota aprobada de una suscripción (ya activada).
   * Debe ser seguro (no lanzar): igualmente se atrapa cualquier fallo, porque el cobro ya quedó registrado.
   * El reclamo atómico en la base evita que un aviso repetido o la conciliación envíen un segundo correo.
   */
  onFirstCharge?: (subscriptionId: string) => Promise<void>;
}

const nowOf = (d: Deps) => (d.now ?? (() => new Date()))();

// ---------- Recepción ----------

export interface WebhookRequest {
  rawBody: string;
  searchParams: URLSearchParams;
  header(name: string): string | null;
}
export interface WebhookResponse {
  status: number;
  body: { ok: boolean; motivo?: string };
  /** Segundos de espera para la cabecera `Retry-After` cuando el estado es 429. */
  retryAfter?: number;
  /** Trabajo para después de responder (`after()`). */
  work?: () => Promise<void>;
}

interface Notification { id?: unknown; type?: unknown; topic?: unknown; action?: unknown; data?: { id?: unknown } }
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const sha256Short = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export async function receiveWebhook(
  req: WebhookRequest,
  deps: Deps & {
    secret: string | undefined;
    log?: (msg: string) => void;
    /**
     * B-27 (b): límite de intentos, consultado SOLO tras verificar la firma. Un aviso sin firma válida ya se rechaza con
     * 401 sin tocar la base (cuesta un HMAC), así que contarlo costaría más que dejarlo pasar; y un aviso legítimo de
     * Mercado Pago nunca debe toparse con un límite pensado para tráfico anónimo. Si se excede: 429 con `Retry-After`
     * (Mercado Pago reintenta), sin guardar nada.
     */
    limiter?: () => Promise<{ allowed: boolean; retryAfter: number }>;
  },
): Promise<WebhookResponse> {
  const log = deps.log ?? ((m: string) => safeLog("mp-webhook", m));
  let body: Notification | null = null;
  try {
    const parsed: unknown = JSON.parse(req.rawBody);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Notification;
  } catch { /* se valida más abajo */ }

  const queryId = req.searchParams.get("data.id");
  const bodyId = body?.data?.id;
  const dataId = queryId ?? (typeof bodyId === "string" || typeof bodyId === "number" ? String(bodyId) : null);

  // 1) Firma, antes de tocar la base.
  const sig = verifyMercadoPagoSignature({
    secret: deps.secret, signature: req.header("x-signature"), requestId: req.header("x-request-id"),
    dataId, now: nowOf(deps),
  });
  if (!sig.ok) {
    log(`firma_rechazada:${sig.reason}`);
    return { status: 401, body: { ok: false, motivo: "firma" } };
  }

  if (deps.limiter) {
    let verdict: { allowed: boolean; retryAfter: number } = { allowed: true, retryAfter: 0 };
    try { verdict = await deps.limiter(); } catch { /* falla abierta: un contador roto no frena un aviso firmado */ }
    if (!verdict.allowed) {
      log("limite_excedido");
      return { status: 429, body: { ok: false, motivo: "limite" }, retryAfter: Math.max(1, verdict.retryAfter) };
    }
  }

  // 2) Forma del aviso.
  if (!body || dataId === null || !ID_RE.test(dataId)) return { status: 400, body: { ok: false, motivo: "aviso_invalido" } };
  const topic = String(body.type ?? body.topic ?? req.searchParams.get("type") ?? req.searchParams.get("topic") ?? "");
  if (!(SUPPORTED_TOPICS as readonly string[]).includes(topic)) return { status: 200, body: { ok: true, motivo: "tema_ignorado" } };
  const action = typeof body.action === "string" ? body.action.slice(0, 80) : null;
  const requestId = req.header("x-request-id");
  const notificationId = body.id !== undefined && body.id !== null ? String(body.id) : requestId ?? sha256Short(req.rawBody);
  const eventKey = `${topic}:${action ?? ""}:${dataId}:${notificationId}`.slice(0, 300);

  // 3) Guardar crudo con clave única.
  let ev;
  try {
    ev = await deps.store.receive({ eventKey, topic, action, resourceId: dataId, requestId, payload: body });
  } catch {
    // No quedó guardado: que Mercado Pago lo reintente.
    return { status: 500, body: { ok: false, motivo: "no_guardado" } };
  }
  // Repetido y ya resuelto (o en manos de otro): nada más que hacer. Solo un `error` se retoma.
  if (!ev.isNew && ev.status !== "error") return { status: 200, body: { ok: true, motivo: "repetido" } };

  return {
    status: 200,
    body: { ok: true },
    work: async () => {
      try { await processEvent(ev.id, deps); } catch { log("procesamiento_fallido_queda_para_conciliacion"); }
    },
  };
}

// ---------- Procesamiento de un aviso ----------

function errorReason(e: unknown): string {
  if (e instanceof MpHttpError) return `mp_http_${e.status}`;
  if (e instanceof Error && e.name === "AbortError") return "mp_timeout";
  if (e instanceof TypeError) return "mp_inaccesible"; // fetch falló (red)
  if (e instanceof Error && /Falta MP_ACCESS_TOKEN/.test(e.message)) return "falta_token";
  return "error_interno";
}

export async function processEvent(eventId: string, deps: Deps): Promise<Outcome | null> {
  const ev = await deps.store.claim(eventId);
  if (!ev) return null; // otro lo tiene, o ya terminó: una sola ejecución por aviso
  let outcome: Outcome;
  try {
    outcome = await resolveEvent(ev, deps);
  } catch (e) {
    outcome = { status: "error", reason: errorReason(e) };
  }
  // Agotados los reintentos, un error deja de reintentarse pero queda visible.
  await deps.store.finish(ev.id, outcome);
  return outcome;
}

async function resolveEvent(ev: EventRow, deps: Deps): Promise<Outcome> {
  const ctx = { receivedAt: new Date(ev.received_at) };
  switch (ev.topic) {
    case "payment":
      return applyPayment(ev.resource_id, deps, ctx);
    case "subscription_authorized_payment": {
      const ap = await deps.reader.getAuthorizedPayment(ev.resource_id);
      if (!ap) return notYet(deps, ctx, "cuota_no_encontrada");
      if (ap.payment?.id === undefined || ap.payment.id === null) return { status: "procesado", reason: "sin_pago_aun" };
      return applyPayment(String(ap.payment.id), deps, { ...ctx, preapprovalId: ap.preapproval_id });
    }
    case "subscription_preapproval":
      return applyPreapproval(ev.resource_id, deps, ctx);
    default:
      return { status: "rechazado", reason: "tema_no_soportado" };
  }
}

interface Ctx { receivedAt: Date | null; preapprovalId?: string }

/** Lo que aún no existe puede estar a punto de existir (carrera con el alta): reintentable mientras el aviso sea reciente. */
function notYet(deps: Deps, ctx: Ctx, reason: string): Outcome {
  const young = ctx.receivedAt && nowOf(deps).getTime() - ctx.receivedAt.getTime() < (deps.graceMs ?? GRACE_MS);
  return young ? { status: "error", reason } : { status: "rechazado", reason };
}

type Found = { sub: SubscriptionRow; externalReference: string } | { outcome: Outcome };

async function findSubscription(deps: Deps, ctx: Ctx, externalReference: string | null | undefined): Promise<Found> {
  const ref = typeof externalReference === "string" ? parseExternalReference(externalReference) : null;
  if (!ref || !externalReference) return { outcome: { status: "rechazado", reason: "referencia_desconocida" } };
  const sub = await deps.store.subscriptionById(ref.subscriptionId);
  if (!sub) return { outcome: { ...notYet(deps, ctx, "suscripcion_desconocida"), externalReference } };
  const base = { subscriptionId: sub.id, externalReference };
  if (sub.user_id !== ref.merchantId || sub.link_id !== ref.linkId) return { outcome: { status: "rechazado", reason: "referencia_no_coincide", ...base } };
  if (sub.provider !== PROVIDER) return { outcome: { status: "rechazado", reason: "proveedor_distinto", ...base } };
  return { sub, externalReference };
}

/**
 * Comisión y retención del cobro: las reales de Mercado Pago si son coherentes; si no, la estimación y retención 0.
 * `feeCop` es el total guardado (Mercado Pago + Lotus); `lotusFeeCop` es la parte de Lotus (plan REAL del comercio,
 * 0 en la beta) y se guarda aparte para mostrarla como línea propia.
 */
export function chargeFigures(amountCop: number, payment: MpPaymentDetail, planId?: PlanId): { feeCop: number; lotusFeeCop: number; withholdingCop: number } {
  const b = chargeBreakdown(amountCop, planId ? { planId } : {});
  const real = sumCharges(payment);
  if (real) {
    const fee = real.feeCop + b.lotusFeeCop;
    if (Number.isSafeInteger(fee) && fee >= 0 && real.withholdingCop >= 0 && fee + real.withholdingCop < amountCop) {
      return { feeCop: fee, lotusFeeCop: b.lotusFeeCop, withholdingCop: real.withholdingCop };
    }
  }
  return { feeCop: b.totalFeeCop, lotusFeeCop: b.lotusFeeCop, withholdingCop: 0 };
}

/** Consulta el pago a Mercado Pago, lo compara con la base y lo registra. Reutilizado por avisos y conciliación. */
export async function applyPayment(paymentId: string, deps: Deps, ctx: Ctx): Promise<Outcome> {
  const payment = await deps.reader.getPayment(paymentId);
  if (!payment) return notYet(deps, ctx, "pago_no_encontrado");

  const found = await findSubscription(deps, ctx, payment.external_reference);
  if ("outcome" in found) return found.outcome;
  const { sub, externalReference } = found;
  const base = { subscriptionId: sub.id, externalReference };

  if (ctx.preapprovalId && sub.provider_ref && sub.provider_ref !== ctx.preapprovalId) return { status: "rechazado", reason: "suscripcion_no_coincide", ...base };
  if (payment.currency_id !== "COP") return { status: "rechazado", reason: "moneda_distinta", ...base };
  if (Number(payment.transaction_amount) !== Number(sub.amount_cop)) return { status: "rechazado", reason: "monto_distinto", ...base };

  const mpStatus = payment.status ?? "";
  const status = mpStatus === "approved" ? "aprobada" : mpStatus === "rejected" || mpStatus === "cancelled" ? "fallida" : null;
  if (!status) return { status: "procesado", reason: `sin_cambio:${mpStatus || "desconocido"}`, ...base };

  const amount = Number(sub.amount_cop);
  const figures = status === "aprobada" ? chargeFigures(amount, payment) : { feeCop: 0, lotusFeeCop: 0, withholdingCop: 0 };
  const next = isFrequency(sub.frequency)
    ? nextChargeAfter(new Date(sub.started_at), { frequency: sub.frequency, installments: sub.installments }, sub.charges_paid + 1)
    : null;

  const wasFirstCharge = sub.charges_paid === 0; // antes de registrar: nada de lo que sigue debe depender de una lectura posterior
  let res;
  try {
    res = await deps.store.recordCharge({
      subscriptionId: sub.id, providerRef: String(payment.id ?? paymentId), status, ...figures,
      paidAt: status === "aprobada" && payment.date_approved ? payment.date_approved : null,
      nextChargeAt: next ? next.toISOString() : null,
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m.includes("subscription_not_chargeable")) return { status: "rechazado", reason: "suscripcion_no_cobrable", ...base };
    if (m.includes("installment_out_of_range")) return { status: "rechazado", reason: "cuota_fuera_de_rango", ...base };
    if (m.includes("invalid_fee") || m.includes("invalid_withholding")) return { status: "rechazado", reason: "cifras_invalidas", ...base };
    throw e;
  }
  // MP-05: neto informado y fecha de disponibilidad. Complementario: un fallo aquí no puede dejar el aviso en
  // error (el cobro ya está registrado); se repite en el siguiente aviso o conciliación del mismo pago.
  if (status === "aprobada") {
    const settle = paymentSettlement(payment, amount);
    await deps.store.setChargeDetails({
      providerRef: String(payment.id ?? paymentId), ...settle, sandbox: (deps.sandbox ?? mpSandboxFromEnv)(),
    }).catch(() => undefined);
  }
  // La primera cuota aprobada de una alta pendiente la activa.
  if (res.created && status === "aprobada" && sub.status === "pendiente") {
    await deps.store.syncState(sub.id, "authorized", next ? next.toISOString() : null);
  }
  // B-26: correo de confirmación de la primera cuota. Un fallo aquí jamás cambia el resultado del cobro.
  if (res.created && status === "aprobada" && wasFirstCharge && deps.onFirstCharge) {
    try { await deps.onFirstCharge(sub.id); } catch { /* el correo se reintenta en la conciliación */ }
  }
  return { status: "procesado", reason: res.created ? undefined : "duplicado", charged: res.created, ...base };
}

/** Consulta la suscripción a Mercado Pago, la compara con la base y refleja su estado. */
export async function applyPreapproval(preapprovalId: string, deps: Deps, ctx: Ctx): Promise<Outcome> {
  const pre = await deps.reader.getPreapproval(preapprovalId);
  if (!pre) return notYet(deps, ctx, "suscripcion_mp_no_encontrada");

  const found = await findSubscription(deps, ctx, pre.external_reference);
  if ("outcome" in found) return found.outcome;
  const { sub, externalReference } = found;
  const base = { subscriptionId: sub.id, externalReference };

  if (sub.provider_ref && sub.provider_ref !== String(pre.id ?? preapprovalId)) return { status: "rechazado", reason: "suscripcion_no_coincide", ...base };
  if (pre.auto_recurring?.currency_id !== "COP") return { status: "rechazado", reason: "moneda_distinta", ...base };
  if (Number(pre.auto_recurring?.transaction_amount) !== Number(sub.amount_cop)) return { status: "rechazado", reason: "monto_distinto", ...base };

  const state: SyncState | null =
    pre.status === "authorized" || pre.status === "paused" || pre.status === "cancelled" || pre.status === "finished" ? pre.status : null;
  if (!state) return { status: "procesado", reason: `sin_cambio:${pre.status ?? "desconocido"}`, ...base };

  const next = pre.next_payment_date && !Number.isNaN(Date.parse(pre.next_payment_date)) ? new Date(pre.next_payment_date).toISOString() : null;
  const changed = await deps.store.syncState(sub.id, state, next);
  return { status: "procesado", reason: changed ? undefined : "sin_cambio", ...base };
}

// ---------- Conciliación (B-24) ----------

export interface ReconcileSummary {
  eventsRetried: number;
  subscriptionsChecked: number;
  chargesRecovered: number;
  rejected: number;
  errors: number;
  timedOut: boolean;
}

/**
 * Red de seguridad horaria: (1) reintenta avisos en error o perdidos; (2) revisa las suscripciones vivas,
 * recupera cuotas aprobadas cuyo aviso nunca llegó y refleja pausas o cancelaciones.
 */
export async function reconcile(deps: Deps, opts: { maxSubscriptions?: number; maxEvents?: number; budgetMs?: number } = {}): Promise<ReconcileSummary> {
  const started = nowOf(deps).getTime();
  const budget = opts.budgetMs ?? 50_000;
  const out: ReconcileSummary = { eventsRetried: 0, subscriptionsChecked: 0, chargesRecovered: 0, rejected: 0, errors: 0, timedOut: false };
  const tally = (o: Outcome | null) => {
    if (!o) return;
    if (o.status === "rechazado") out.rejected++;
    else if (o.status === "error") out.errors++;
    if (o.charged) out.chargesRecovered++;
  };
  const outOfTime = () => nowOf(deps).getTime() - started > budget;

  for (const id of await deps.store.listRetryable(opts.maxEvents ?? 50, nowOf(deps))) {
    if (outOfTime()) { out.timedOut = true; return out; }
    const o = await processEvent(id, deps);
    if (o) out.eventsRetried++;
    tally(o);
  }

  for (const sub of await deps.store.liveSubscriptions(opts.maxSubscriptions ?? 100)) {
    if (outOfTime()) { out.timedOut = true; return out; }
    if (!sub.provider_ref) continue;
    out.subscriptionsChecked++;
    const ctx: Ctx = { receivedAt: null, preapprovalId: sub.provider_ref };
    try {
      const known = await deps.store.knownChargeRefs(sub.id);
      const aps = await deps.reader.listAuthorizedPayments(sub.provider_ref);
      // Las más antiguas primero: así las cuotas quedan numeradas en el orden en que ocurrieron.
      const ordered = [...aps].sort((a, b) => Date.parse(a.date_created ?? "") - Date.parse(b.date_created ?? "") || 0);
      const ids = ordered.map((a) => a.payment?.id).filter((v): v is string | number => v !== undefined && v !== null).map(String);
      for (const pid of ids) {
        if (known.has(pid)) continue;
        tally(await applyPayment(pid, deps, ctx));
      }
      tally(await applyPreapproval(sub.provider_ref, deps, { receivedAt: null }));
    } catch (e) {
      out.errors++;
      safeLog("mp-conciliacion", errorReason(e), { suscripcion: sub.id });
    }
  }
  return out;
}
