// Plan efectivo del comercio (B-23). Puro: se prueba con node --experimental-strip-types.
// Por defecto es BETA_EFFECTIVE_PLAN (en la beta nadie paga y todos operan como Premium). Solo un
// administrador puede simular otro plan, y solo en su propia cuenta: para cualquier otro usuario el valor
// guardado se ignora aunque exista.

import { BETA_EFFECTIVE_PLAN, type PlanId } from "../payments/billing.ts";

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
