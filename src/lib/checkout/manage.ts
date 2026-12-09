import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { hashManageToken, isWellFormedToken } from "@/lib/payments/tokens";
import { isFrequency, type Frequency } from "@/lib/links/model";
import { cancelSubscriptionById, retryPendingCancellations, type CancelOutcome } from "./charges";

export interface ManagedSubscription {
  id: string;
  status: "pendiente" | "activa" | "completada" | "cancelada";
  payerName: string;
  amountCop: number;
  frequency: Frequency;
  installments: number | null;
  chargesPaid: number;
  startedAt: string;
  nextChargeAt: string | null;
  cancelledAt: string | null;
  /** Se pidió cancelar y la pasarela aún no lo confirmó (B-21): sigue viva, se reintenta. */
  cancelRequestedAt: string | null;
  linkTitle: string;
  merchantName: string;
  charges: { installmentNo: number; amountCop: number; paidAt: string }[];
}

/** Suscripción del pagador a partir de su token secreto. null = token inválido o entorno sin servidor. */
export async function loadByToken(token: string): Promise<ManagedSubscription | null> {
  if (!isWellFormedToken(token)) return null;
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, user_id, status, payer_name, amount_cop, frequency, installments, charges_paid, started_at, next_charge_at, cancelled_at, cancel_requested_at, payment_links(title)")
    .eq("manage_token_hash", hashManageToken(token))
    .maybeSingle();
  if (!sub || !isFrequency(sub.frequency)) return null;

  const [{ data: merchant }, { data: charges }] = await Promise.all([
    admin.from("profiles").select("first_name, last_name, business_name").eq("id", sub.user_id).maybeSingle(),
    admin.from("charges").select("installment_no, amount_cop, paid_at").eq("subscription_id", sub.id).eq("status", "aprobada").order("installment_no"),
  ]);
  const link = Array.isArray(sub.payment_links) ? sub.payment_links[0] : sub.payment_links;
  return {
    id: sub.id,
    status: sub.status,
    payerName: sub.payer_name,
    amountCop: Number(sub.amount_cop),
    frequency: sub.frequency,
    installments: sub.installments,
    chargesPaid: sub.charges_paid,
    startedAt: sub.started_at,
    nextChargeAt: sub.next_charge_at,
    cancelledAt: sub.cancelled_at,
    cancelRequestedAt: sub.cancel_requested_at ?? null,
    linkTitle: link?.title ?? "Suscripción",
    merchantName: merchant?.business_name?.trim() || [merchant?.first_name, merchant?.last_name].filter(Boolean).join(" ") || "Tu comercio",
    charges: (charges ?? []).map((c) => ({ installmentNo: c.installment_no, amountCop: Number(c.amount_cop), paidAt: c.paid_at })),
  };
}

/** El pagador cancela su propia suscripción con el token. */
export async function cancelByToken(token: string): Promise<CancelOutcome> {
  if (!isWellFormedToken(token)) return "error";
  const admin = getSupabaseAdmin();
  if (!admin) return "error";
  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, provider, provider_ref")
    .eq("manage_token_hash", hashManageToken(token))
    .maybeSingle();
  if (!sub) return "error";
  return cancelSubscriptionById(admin, sub);
}

/** Si la cancelación quedó en curso, la reintenta al abrir `/s/<token>`. Devuelve true si quedó cancelada. */
export async function retryCancelByToken(token: string): Promise<boolean> {
  if (!isWellFormedToken(token)) return false;
  const admin = getSupabaseAdmin();
  if (!admin) return false;
  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, status, provider, provider_ref, cancel_requested_at")
    .eq("manage_token_hash", hashManageToken(token))
    .maybeSingle();
  if (!sub) return false;
  return (await retryPendingCancellations(admin, [sub])) > 0;
}
