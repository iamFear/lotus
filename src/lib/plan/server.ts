import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdmin } from "@/lib/payouts/admin";
import { maxActiveLinksFor, resolveEffectivePlan, type EffectivePlan } from "./effective";
import type { PlanId } from "@/lib/payments/billing";
import {
  ACTIVE_LINK_STATUS, LIVE_SUBSCRIPTION_STATUSES, parseUsageRow, type PlanUsage,
} from "./usage";

export interface MerchantPlan extends EffectivePlan {
  userIsAdmin: boolean;
}

/**
 * Plan efectivo del comercio. La simulación solo cuenta si `userId` es administrador (se verifica aquí,
 * en el servidor): el valor guardado de cualquier otro usuario se ignora. Si la columna aún no existe o la
 * lectura falla, se usa el plan por defecto.
 */
export async function loadMerchantPlan(client: SupabaseClient, userId: string): Promise<MerchantPlan> {
  const userIsAdmin = isAdmin(userId);
  let simulated: unknown = null;
  if (userIsAdmin) {
    const { data } = await client.from("profiles").select("plan_simulated").eq("id", userId).maybeSingle();
    simulated = (data as { plan_simulated?: unknown } | null)?.plan_simulated ?? null;
  }
  return { ...resolveEffectivePlan({ userIsAdmin, simulated }), userIsAdmin };
}

/** Uso del comercio para /dashboard/plan (links activos, suscriptores activos y monto del mes en Bogotá). */
export async function loadPlanUsage(client: SupabaseClient, userId: string): Promise<PlanUsage | null> {
  const { data, error } = await client.rpc("lotus_plan_usage", { p_user_id: userId });
  return error ? null : parseUsageRow(data);
}

/** Links activos del comercio, o null si no se pudo contar (quien llama decide: las altas fallan cerradas). */
export async function countActiveLinks(client: SupabaseClient, userId: string): Promise<number | null> {
  const { count, error } = await client.from("payment_links").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("status", ACTIVE_LINK_STATUS);
  return error || count === null ? null : count;
}

/** Suscriptores vivos (activa o pendiente) del comercio, o null si no se pudo contar. */
export async function countLiveSubscribers(client: SupabaseClient, userId: string): Promise<number | null> {
  const { count, error } = await client.from("subscriptions").select("id", { count: "exact", head: true })
    .eq("user_id", userId).in("status", [...LIVE_SUBSCRIPTION_STATUSES]);
  return error || count === null ? null : count;
}

/** Plan efectivo + uso, para las pantallas que muestran avisos. El uso es null si no se pudo leer (no se muestran avisos). */
export async function loadPlanContext(client: SupabaseClient, userId: string) {
  const [plan, usage] = await Promise.all([loadMerchantPlan(client, userId), loadPlanUsage(client, userId)]);
  return { plan, usage };
}

/**
 * Copia el tope de links del plan efectivo a `profiles.max_active_links` (lo aplica el trigger de la base, B-27 c).
 * Solo el servidor con service role puede escribirla. Se llama cuando cambia el plan efectivo (hoy: la simulación del
 * administrador; en la beta el plan real es Premium → null). Cuando haya cobro real de planes, llamar aquí al cambiar de plan.
 */
export async function syncMaxActiveLinks(admin: SupabaseClient, userId: string, planId: PlanId): Promise<boolean> {
  const { error } = await admin.from("profiles").update({ max_active_links: maxActiveLinksFor(planId) }).eq("id", userId);
  return !error;
}
