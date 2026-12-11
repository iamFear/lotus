// Contenido del diálogo de límite de links (B-23). Puro: se prueba con node --experimental-strip-types.
// Todo sale de LOTUS_PLANS; no hay textos de planes escritos a mano aquí.

import { LOTUS_PLANS, getPlan, type LotusPlan, type PlanId } from "../payments/billing.ts";
import { cop } from "../format.ts";

export interface UpgradeCard {
  id: PlanId;
  nombre: string;
  priceLabel: string;
  perks: string[];
}

/** Planes con precio mensual MAYOR al actual. A medida (precio a convenir) y Pro no tienen planes superiores. */
export function upgradeOptions(planId: PlanId): LotusPlan[] {
  const current = getPlan(planId);
  if (current.priceCop === null) return [];
  const base = current.priceCop;
  return LOTUS_PLANS.filter((p) => p.priceCop !== null && p.priceCop > base);
}

/** Ventajas clave de un plan, tomadas de sus datos (máximo 3). */
export function planPerks(plan: LotusPlan): string[] {
  const perks = [
    plan.maxActiveLinks === null ? "Links activos sin límite" : `Hasta ${plan.maxActiveLinks} ${plan.maxActiveLinks === 1 ? "link activo" : "links activos"}`,
    plan.maxActiveSubscribers === null ? "Suscriptores sin límite" : `Hasta ${plan.maxActiveSubscribers} suscriptores activos`,
  ];
  const sameDay = plan.releaseTerm === "t0";
  const noFee = plan.lotusFeeBps === 0;
  if (sameDay && noFee) perks.push("Retiro el mismo día y sin comisión de Lotus");
  else if (sameDay) perks.push("Retiro el mismo día");
  else if (noFee) perks.push("Sin comisión de Lotus");
  return perks;
}

export function upgradeCards(planId: PlanId): UpgradeCard[] {
  return upgradeOptions(planId).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    priceLabel: `${cop(p.priceCop ?? 0)}/mes`,
    perks: planPerks(p),
  }));
}

/** Por qué no se pudo: el plan actual y su tope de links activos. */
export function limitExplanation(planId: PlanId): string {
  const plan = getPlan(planId);
  const n = plan.maxActiveLinks;
  if (n === null) return "Llegaste al límite de links activos de tu plan.";
  return `Tu plan ${plan.nombre} permite ${n} ${n === 1 ? "link activo y ya lo usas" : "links activos y ya los usas"}.`;
}

export type LimitDialogContext = "create" | "reactivate";

export function limitDialogTitle(context: LimitDialogContext): string {
  return context === "reactivate" ? "No pudimos crear ni reactivar el link" : "No pudimos crear el link";
}
