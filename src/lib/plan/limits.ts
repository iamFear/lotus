// Decisiones de límite del plan (B-23). Puro: se prueba con node --experimental-strip-types.
// Solo frenan ALTAS NUEVAS (crear/activar un link, recibir un suscriptor nuevo). Los cobros y las cuotas de
// suscripciones existentes nunca pasan por aquí.

import { checkPlanLimit, type PlanId } from "../payments/billing.ts";

export const PLAN_PAGE = "/dashboard/plan";

export const LINK_LIMIT_MESSAGE =
  "Llegaste al límite de links activos de tu plan. Pausa o archiva uno, o revisa tu plan para ver cuándo podrás tener más.";

/** Lo ve el PAGADOR: no revela el plan ni los límites del comercio. */
export const SUBSCRIBER_LIMIT_MESSAGE = "Este link no está recibiendo nuevas suscripciones por ahora.";

export type LimitDecision = { allowed: true; warn: boolean } | { allowed: false };

/** ¿Puede el comercio crear (o reactivar) un link más, con `activeLinks` activos ahora? */
export function decideNewLink(planId: PlanId, activeLinks: number): LimitDecision {
  const c = checkPlanLimit(planId, "link", activeLinks);
  return c.allowed ? { allowed: true, warn: c.warn } : { allowed: false };
}

/** ¿Puede el comercio recibir un suscriptor nuevo, con `activeSubscribers` vivos ahora? */
export function decideNewSubscriber(planId: PlanId, activeSubscribers: number): LimitDecision {
  const c = checkPlanLimit(planId, "subscriber", activeSubscribers);
  return c.allowed ? { allowed: true, warn: c.warn } : { allowed: false };
}
