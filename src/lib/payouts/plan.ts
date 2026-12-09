// Plazo de retiro por plan (B-16). El plazo cuenta desde la aprobación de cada cobro y NO depende de la
// liberación de Mercado Pago. Puro: se prueba con node --experimental-strip-types.

import { BETA_EFFECTIVE_PLAN, releaseTermForPlan, type PlanId } from "../payments/billing.ts";
import { RELEASE_TERMS } from "../payments/fees.ts";

/** Días de espera del plan: 0 (Premium, Pro, A medida) o 14 (Gratis). */
export function releaseDaysForPlan(planId: PlanId): number {
  const term = releaseTermForPlan(planId);
  return RELEASE_TERMS.find((t) => t.id === term)?.days ?? 14;
}

/** Plan con el que se calcula el saldo hoy: en la beta nadie paga y todos operan como Premium. */
export function effectiveReleaseDays(): number {
  return releaseDaysForPlan(BETA_EFFECTIVE_PLAN);
}

/** «Retiras el mismo día.» / «Retiras a 14 días de cada cobro.» */
export function releaseLine(days: number): string {
  return days === 0 ? "Retiras el mismo día." : `Retiras a ${days} días de cada cobro.`;
}
