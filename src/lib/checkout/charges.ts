import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaymentProvider } from "@/lib/payments";
import { chargeBreakdown } from "@/lib/payments/billing";
import { isFrequency, nextChargeAfter } from "@/lib/links/model";

export interface ChargeableSubscription {
  id: string;
  status: string;
  amount_cop: number;
  frequency: string;
  installments: number | null;
  charges_paid: number;
  started_at: string;
  next_charge_at: string | null;
  provider: string;
  provider_ref: string | null;
  cancel_requested_at?: string | null;
}

export type ChargeOutcome = { ok: true } | { ok: false; error: string };

/**
 * Cobra la siguiente cuota de una suscripción con el proveedor y la registra. Hoy lo dispara el
 * comercio con «Simular siguiente cobro» (solo con el mock); con una pasarela real lo dispara la
 * tarea programada de Lotus. `admin` es el cliente con service role. El llamador ya verificó que la
 * suscripción pertenece al comercio autenticado.
 */
export async function chargeNextInstallment(
  admin: SupabaseClient,
  sub: ChargeableSubscription,
  simulate?: "aprobado" | "rechazado",
): Promise<ChargeOutcome> {
  if (sub.status !== "activa") return { ok: false, error: "La suscripción ya no está activa." };
  if (sub.cancel_requested_at) return { ok: false, error: "Esta suscripción tiene una cancelación en curso." };
  if (!isFrequency(sub.frequency) || !sub.provider_ref) return { ok: false, error: "La suscripción no se puede cobrar." };

  let provider;
  try {
    provider = getPaymentProvider(sub.provider);
  } catch {
    return { ok: false, error: "El proveedor de esta suscripción no está disponible en este entorno." };
  }
  // B-19: si la pasarela lleva el calendario, Lotus no cobra cuotas (tampoco una tarea programada).
  if (provider.managesSchedule) return { ok: false, error: "Mercado Pago cobra las cuotas siguientes por su cuenta: Lotus no las cobra." };
  const installmentNo = sub.charges_paid + 1;
  const amountCop = Number(sub.amount_cop);

  let result;
  try {
    result = await provider.chargeInstallment({
      providerRef: sub.provider_ref,
      installmentNo,
      amountCop,
      idempotencyKey: `${sub.id}:${installmentNo}:${crypto.randomUUID()}`,
      simulate: provider.supportsSimulation ? simulate : undefined,
    });
  } catch {
    return { ok: false, error: "No pudimos comunicarnos con el proveedor de pagos. No se hizo ningún cobro." };
  }

  const terms = { frequency: sub.frequency, installments: sub.installments };
  const next = nextChargeAfter(new Date(sub.started_at), terms, installmentNo);
  const breakdown = chargeBreakdown(amountCop); // plan REAL del comercio (nunca el simulado)
  const { error } = await admin.rpc("lotus_apply_charge", {
    p_subscription_id: sub.id,
    p_installment_no: installmentNo,
    p_due_at: sub.next_charge_at ?? new Date().toISOString(),
    p_fee_cop: result.status === "approved" ? breakdown.totalFeeCop : 0,
    p_status: result.status === "approved" ? "aprobada" : "fallida",
    p_provider_ref: result.status === "approved" ? result.chargeRef : null,
    p_next_charge_at: next?.toISOString() ?? null,
  });
  if (error) return { ok: false, error: "No pudimos registrar el cobro. Inténtalo de nuevo." };
  // B-25: la comisión de Lotus se guarda aparte (ya va incluida en fee_cop) para mostrarla como línea propia.
  if (result.status === "approved" && breakdown.lotusFeeCop > 0 && result.chargeRef) {
    await admin.rpc("lotus_set_charge_lotus_fee", {
      p_provider: sub.provider, p_provider_ref: result.chargeRef, p_lotus_fee_cop: breakdown.lotusFeeCop,
    });
  }
  return result.status === "approved" ? { ok: true } : { ok: false, error: result.reason };
}

export type CancelOutcome = "cancelada" | "en_curso" | "error";

/**
 * Cancela primero en el proveedor y solo si lo confirma marca la suscripción como cancelada (B-21).
 * Si el proveedor falla, no se muestra una cancelación que no ocurrió: se registra la solicitud
 * (`cancel_requested_at`) y se reintenta en la siguiente visita del pagador o del comercio.
 * Idempotente: repetirla sobre una suscripción ya cancelada no hace daño.
 */
export async function cancelSubscriptionById(
  admin: SupabaseClient,
  sub: { id: string; provider: string; provider_ref: string | null },
): Promise<CancelOutcome> {
  if (sub.provider_ref) {
    try {
      await getPaymentProvider(sub.provider).cancelSubscription(sub.provider_ref);
    } catch {
      const { error } = await admin.rpc("lotus_request_cancel", { p_subscription_id: sub.id });
      return error ? "error" : "en_curso";
    }
  }
  const { error } = await admin.rpc("lotus_cancel_subscription", { p_subscription_id: sub.id });
  return error ? "error" : "cancelada";
}

/** Reintenta las cancelaciones que el proveedor no confirmó. Devuelve cuántas quedaron canceladas. */
export async function retryPendingCancellations(
  admin: SupabaseClient,
  subs: { id: string; status: string; provider: string; provider_ref: string | null; cancel_requested_at?: string | null }[],
): Promise<number> {
  const pending = subs.filter((s) => s.cancel_requested_at && (s.status === "activa" || s.status === "pendiente"));
  const results = await Promise.all(pending.map((s) => cancelSubscriptionById(admin, s)));
  return results.filter((r) => r === "cancelada").length;
}
