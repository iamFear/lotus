"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/links/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/payouts/admin";
import { maxActiveLinksFor, resolveEffectivePlan } from "@/lib/plan/effective";

/**
 * «Quiero este plan» (B-23): solo registra el interés, sin cobrar nada. Una vez por plan y comercio: pulsar dos
 * veces no duplica (ON CONFLICT DO NOTHING). Se escribe con la sesión del comercio; RLS exige que `user_id` sea el suyo.
 */
export async function expressPlanInterestAction(form: FormData): Promise<void> {
  const plan = form.get("plan");
  if (plan !== "premium" && plan !== "pro") return;
  const { sb, userId } = await requireMerchant();
  const { error } = await sb.from("plan_interest")
    .upsert({ user_id: userId, plan }, { onConflict: "user_id,plan", ignoreDuplicates: true });
  if (error) redirect("/dashboard/plan?interes=error");
  revalidatePath("/dashboard/plan");
}

/**
 * Solo administradores: simula otro plan en SU propia cuenta para probar los límites. La verificación es del
 * servidor (la sesión se valida contra Auth y el id se compara con LOTUS_ADMIN_USER_IDS); la escritura usa service
 * role porque el comercio no tiene permiso de UPDATE sobre `profiles.plan_simulated`. Un no administrador no cambia nada.
 */
export async function simulatePlanAction(form: FormData): Promise<void> {
  const choice = form.get("simulate");
  if (choice !== "beta" && choice !== "gratis" && choice !== "pro") return;
  const { userId } = await requireMerchant();
  if (!isAdmin(userId)) return;
  const admin = getSupabaseAdmin();
  if (!admin) redirect("/dashboard/plan?simular=error");
  // El tope de links del plan simulado viaja en la misma escritura: la base lo aplica aunque se llame directo a la API (B-27 c).
  const simulated = choice === "beta" ? null : choice;
  const { planId } = resolveEffectivePlan({ userIsAdmin: true, simulated });
  const { error } = await admin.from("profiles")
    .update({ plan_simulated: simulated, max_active_links: maxActiveLinksFor(planId) }).eq("id", userId);
  if (error) redirect("/dashboard/plan?simular=error");
  revalidatePath("/dashboard", "layout");
}
