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
  if (!isFrequency(sub.frequency) || !sub.provider_ref) return { ok: false, error: "La suscripción no se puede cobrar." };

  let provider;
  try {
    provider = getPaymentProvider(sub.provider);
  } catch {
    return { ok: false, error: "El proveedor de esta suscripción no está disponible en este entorno." };
  }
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
  const { error } = await admin.rpc("lotus_apply_charge", {
    p_subscription_id: sub.id,
    p_installment_no: installmentNo,
    p_due_at: sub.next_charge_at ?? new Date().toISOString(),
    p_fee_cop: result.status === "approved" ? chargeBreakdown(amountCop /* plazo t0 por defecto hasta que exista el plazo guardado por comercio */).totalFeeCop : 0,
    p_status: result.status === "approved" ? "aprobada" : "fallida",
    p_provider_ref: result.status === "approved" ? result.chargeRef : null,
    p_next_charge_at: next?.toISOString() ?? null,
  });
  if (error) return { ok: false, error: "No pudimos registrar el cobro. Inténtalo de nuevo." };
  return result.status === "approved" ? { ok: true } : { ok: false, error: result.reason };
}

/** Cancela en la base y en el proveedor. Idempotente. */
export async function cancelSubscriptionById(
  admin: SupabaseClient,
  sub: { id: string; provider: string; provider_ref: string | null },
): Promise<boolean> {
  const { data, error } = await admin.rpc("lotus_cancel_subscription", { p_subscription_id: sub.id });
  if (error) return false;
  if (data === true && sub.provider_ref) {
    // Los cobros futuros ya quedaron detenidos en Lotus; si el proveedor falla, el reintento de
    // una conciliación futura lo corrige. No se bloquea la cancelación del pagador por eso.
    try {
      await getPaymentProvider(sub.provider).cancelSubscription(sub.provider_ref);
    } catch {
      // ver comentario anterior
    }
  }
  return true;
}
