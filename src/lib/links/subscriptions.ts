import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { retryPendingCancellations } from "@/lib/checkout/charges";
import { loadSubscriptions, type SubscriptionRow } from "./queries";

/**
 * Lee las suscripciones del comercio y, si alguna tiene una cancelación que el proveedor no confirmó
 * (B-21), la reintenta y vuelve a leer. Es barato: solo actúa cuando hay solicitudes pendientes.
 */
export async function loadSubscriptionsRetryingCancels(
  sb: SupabaseClient, opts: { linkId?: string; limit?: number } = {},
): Promise<SubscriptionRow[]> {
  const subs = await loadSubscriptions(sb, opts);
  const admin = getSupabaseAdmin();
  if (!admin || !subs.some((s) => s.cancel_requested_at && (s.status === "activa" || s.status === "pendiente"))) return subs;
  const done = await retryPendingCancellations(admin, subs);
  return done > 0 ? loadSubscriptions(sb, opts) : subs;
}
