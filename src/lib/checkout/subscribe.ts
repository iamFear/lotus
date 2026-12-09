import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments";
import { chargeBreakdown } from "@/lib/payments/billing";
import { newManageToken } from "@/lib/payments/tokens";
import { isFrequency, nextChargeAfter } from "@/lib/links/model";
import type { CheckoutInput } from "./payer";

export type SubscribeResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

export const CHECKOUT_UNAVAILABLE =
  "Los cobros de prueba todavía no están habilitados en este entorno. Avísale a quien te envió el link.";

/**
 * Alta de un pagador en un link (B-10). Orden: (1) leer el link y SUS importes de la base,
 * (2) pedirle al proveedor la suscripción y la primera cuota, (3) solo si lo aprueba, registrarlo
 * todo en una transacción de base de datos. Nada del navegador decide montos ni estados.
 */
export async function subscribeToLink(slug: string, input: CheckoutInput): Promise<SubscribeResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: CHECKOUT_UNAVAILABLE };

  const { data: link, error: linkErr } = await admin
    .from("payment_links")
    .select("id, status, amount_cop, frequency, installments")
    .eq("slug", slug)
    .maybeSingle();
  if (linkErr) return { ok: false, error: "No pudimos procesar tu suscripción. Inténtalo de nuevo en un momento." };
  if (!link || link.status === "archivado" || !isFrequency(link.frequency))
    return { ok: false, error: "Este link ya no está disponible." };
  if (link.status !== "activo") return { ok: false, error: "Este link no está recibiendo nuevas suscripciones por ahora." };

  const amountCop = Number(link.amount_cop);
  const provider = getPaymentProvider();
  const idempotencyKey = crypto.randomUUID();

  let started;
  try {
    started = await provider.startSubscription({
      idempotencyKey,
      amountCop,
      frequency: link.frequency,
      installments: link.installments,
      payer: input.payer,
      simulate: provider.supportsSimulation ? input.simulate : undefined,
    });
  } catch {
    return { ok: false, error: "No pudimos comunicarnos con el proveedor de pagos. No se hizo ningún cobro; inténtalo de nuevo." };
  }
  if (started.status === "rejected") return { ok: false, error: started.reason };

  const now = new Date();
  const { token, hash } = newManageToken();
  const { error } = await admin.rpc("lotus_start_subscription", {
    p_link_id: link.id,
    p_payer_name: input.payer.name,
    p_payer_email: input.payer.email,
    p_payer_phone: input.payer.phone,
    p_provider: provider.id,
    p_provider_ref: started.providerRef,
    p_manage_token_hash: hash,
    p_terms_accepted_at: now.toISOString(),
    p_fee_cop: chargeBreakdown(amountCop /* plazo t0 por defecto hasta que exista el plazo guardado por comercio */).totalFeeCop,
    p_next_charge_at: nextChargeAfter(now, { frequency: link.frequency, installments: link.installments }, 1)?.toISOString() ?? null,
    p_charge_ref: started.chargeRef,
  });

  if (error) {
    // El proveedor ya aprobó pero no quedó registrado: se deshace en el proveedor para no dejar un
    // cobro huérfano (con el mock es un no-op; con una pasarela real es el paso crítico).
    await provider.cancelSubscription(started.providerRef).catch(() => {});
    if (error.code === "23505") return { ok: false, error: "Ya tienes una suscripción activa a este link con ese correo." };
    if (error.message.includes("link_unavailable")) return { ok: false, error: "Este link ya no está disponible." };
    return { ok: false, error: "No pudimos registrar tu suscripción. Inténtalo de nuevo en un momento." };
  }
  return { ok: true, token };
}
