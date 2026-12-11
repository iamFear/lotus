// Orquestación del correo de confirmación (B-26) con puertos inyectados: se prueba sin red ni base de datos.
// La implementación real (Supabase + Resend) vive en send-confirmation.ts (solo servidor).
//
// Garantías:
//  * Nada de esto lanza jamás: un fallo del correo no cambia el resultado del cobro (`runConfirmation` atrapa todo).
//  * Si el correo está apagado (sin llave, sandbox sin redirección, sin URL pública) NO se reclama el envío: no gasta intentos.
//  * Un solo correo por suscripción: el reclamo atómico vive en la base (lotus_claim_confirmation_email).
import { buildConfirmationEmail } from "./confirmation.ts";
import { resolveDestination, type MailConfig } from "./destination.ts";
import type { EmailMessage, SendResult } from "./resend.ts";
import { safeLog } from "../security/log.ts";
import { isFrequency } from "../links/model.ts";

/** Lo que se sabe de la suscripción ANTES de reclamar el envío. */
export interface ConfirmationPeek {
  provider: string;
  sandbox: boolean;
  payerEmail: string;
  manageTokenHash: string;
}

/** Datos del correo, devueltos por el reclamo atómico. */
export interface ClaimedConfirmation {
  payerName: string;
  payerEmail: string;
  amountCop: number;
  frequency: string;
  installments: number | null;
  nextChargeAt: string | null;
  linkTitle: string;
  merchantName: string;
  paidAt: string;
  sandbox: boolean;
  provider: string;
}

export interface ConfirmationStore {
  /** null = no hay suscripción, o aún no tiene una cuota aprobada. */
  peek(subscriptionId: string): Promise<ConfirmationPeek | null>;
  /** null = otro proceso lo tiene, ya se envió, se agotaron los intentos o no hay cuota aprobada. */
  claim(subscriptionId: string): Promise<ClaimedConfirmation | null>;
  finish(subscriptionId: string, ok: boolean, countAttempt: boolean): Promise<void>;
}

export interface ConfirmationPorts {
  config: MailConfig | null;
  store: ConfirmationStore;
  send(msg: EmailMessage): Promise<SendResult>;
  /** Enlace absoluto a /s/<token>, o null si no se puede armar de forma confiable. */
  manageUrl(subscriptionId: string, peek: ConfirmationPeek): string | null;
  /** Cobro de prueba según el proveedor y el entorno (ver isSandboxCharge). */
  isSandbox(o: { chargeSandbox: boolean; provider: string }): boolean;
  log?: (msg: string) => void;
}

export type ConfirmationOutcome =
  | { status: "enviado" }
  | { status: "omitido"; reason: string }
  | { status: "reintentable"; reason: string }
  | { status: "fallido"; reason: string }
  | { status: "error" };

export const idempotencyKeyFor = (subscriptionId: string) => `confirmacion-suscripcion/${subscriptionId}`;

export async function runConfirmation(subscriptionId: string, ports: ConfirmationPorts): Promise<ConfirmationOutcome> {
  const log = ports.log ?? ((m: string) => safeLog("correo-confirmacion", m));
  let claimed = false;
  try {
    // 1) Sin reclamar nada: ¿se enviaría? (sin llave, sandbox sin redirección, sin enlace → se omite sin gastar intentos).
    const peek = await ports.store.peek(subscriptionId);
    if (!peek) return { status: "omitido", reason: "sin_cobro_aprobado" };
    const url = ports.manageUrl(subscriptionId, peek);
    if (!url) return { status: "omitido", reason: "sin_enlace" };
    const first = resolveDestination(ports.config, {
      sandbox: ports.isSandbox({ chargeSandbox: peek.sandbox, provider: peek.provider }), payerEmail: peek.payerEmail,
    });
    if (!first.send) return { status: "omitido", reason: first.reason };

    // 2) Reclamo atómico: solo un proceso envía.
    const data = await ports.store.claim(subscriptionId);
    if (!data) return { status: "omitido", reason: "sin_reclamo" };
    claimed = true;

    // 3) Destino definitivo con los datos del reclamo (por si algo cambió entre el peek y el reclamo).
    const dest = resolveDestination(ports.config, {
      sandbox: ports.isSandbox({ chargeSandbox: data.sandbox, provider: data.provider }), payerEmail: data.payerEmail,
    });
    if (!dest.send || !ports.config || !isFrequency(data.frequency)) {
      claimed = false;
      await ports.store.finish(subscriptionId, false, false);
      return { status: "omitido", reason: dest.send ? "datos_invalidos" : dest.reason };
    }

    const mail = buildConfirmationEmail({
      payerName: data.payerName, merchantName: data.merchantName, linkTitle: data.linkTitle, amountCop: data.amountCop,
      frequency: data.frequency, installments: data.installments, paidAt: data.paidAt, nextChargeAt: data.nextChargeAt,
      manageUrl: url, // los últimos 4 de la tarjeta no están disponibles sin llamadas nuevas: se omiten
    });
    const res = await ports.send({
      from: ports.config.from, to: [dest.to], subject: `${dest.subjectPrefix}${mail.subject}`,
      html: mail.html, text: mail.text, idempotencyKey: idempotencyKeyFor(subscriptionId),
    });

    claimed = false;
    if (res.ok) {
      await ports.store.finish(subscriptionId, true, false);
      return { status: "enviado" };
    }
    await ports.store.finish(subscriptionId, false, true);
    // Solo código y id interno: ni el correo (ni enmascarado) ni el cuerpo de la respuesta de Resend.
    log(`${res.reason}${res.retryable ? ":se_reintenta" : ""}:suscripcion:${subscriptionId}`);
    return res.retryable ? { status: "reintentable", reason: res.reason } : { status: "fallido", reason: res.reason };
  } catch {
    // Nunca se propaga: ni el mensaje del error (podría traer datos personales) ni la pila.
    try { log(`error_interno:suscripcion:${subscriptionId}`); } catch { /* nada */ }
    if (claimed) await ports.store.finish(subscriptionId, false, true).catch(() => undefined);
    return { status: "error" };
  }
}
