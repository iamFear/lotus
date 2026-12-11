// Plan efectivo del comercio (B-23). Puro: se prueba con node --experimental-strip-types.
// Por defecto es BETA_EFFECTIVE_PLAN (en la beta nadie paga y todos operan como Premium). Solo un
// administrador puede simular otro plan, y solo en su propia cuenta: para cualquier otro usuario el valor
// guardado se ignora aunque exista.

import { BETA_EFFECTIVE_PLAN, getPlan, type PlanId } from "../payments/billing.ts";

export const SIMULABLE_PLANS = ["gratis", "premium", "pro"] as const;
export type SimulablePlan = (typeof SIMULABLE_PLANS)[number];

export function parseSimulatedPlan(value: unknown): SimulablePlan | null {
  return typeof value === "string" && (SIMULABLE_PLANS as readonly string[]).includes(value) ? (value as SimulablePlan) : null;
}

export interface EffectivePlan {
  planId: PlanId;
  /** true si el administrador está viendo un plan distinto del que le toca por defecto. */
  simulating: boolean;
}

export function resolveEffectivePlan(input: { userIsAdmin: boolean; simulated: unknown }): EffectivePlan {
  const simulated = input.userIsAdmin ? parseSimulatedPlan(input.simulated) : null;
  if (simulated && simulated !== BETA_EFFECTIVE_PLAN) return { planId: simulated, simulating: true };
  return { planId: BETA_EFFECTIVE_PLAN, simulating: false };
}

/**
 * Tope de links activos que se copia a `profiles.max_active_links` para que la BASE lo aplique también a quien llama
 * directo a la API del cliente (B-27 c). Sale del mismo modelo de planes (`getPlan`): no hay números duplicados. null = sin tope.
 */
export function maxActiveLinksFor(planId: PlanId): number | null {
  return getPlan(planId).maxActiveLinks;
}

/** Código estable del error que lanza el trigger de la base cuando se supera el tope (supabase/migrations …_hardening.sql). */
export const PLAN_LINK_LIMIT_CODE = "plan_link_limit";

export function isPlanLinkLimitError(error: { message?: string } | null | undefined): boolean {
  return typeof error?.message === "string" && error.message.includes(PLAN_LINK_LIMIT_CODE);
}
