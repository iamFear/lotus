// Cobro de Lotus a los comercios. Hay dos modelos guardados y uno activo.
// Funciones puras, sin dependencias de Next: se prueban con node --experimental-strip-types.

import { mpFeeEstimate, type ReleaseTerm } from "./fees.ts";

export type BillingModel = "plan" | "por_cobro";

/** Modelo de cobro activo. Cambiar esta línea a "por_cobro" activa el modelo alterno. */
export const ACTIVE_BILLING_MODEL: BillingModel = "plan";

export type PlanId = "gratis" | "premium" | "pro" | "a_medida";

export interface LotusPlan {
  id: PlanId;
  nombre: string;
  /** Precio mensual en COP; null = a convenir. */
  priceCop: number | null;
  /** Precio anual en COP, si existe. */
  annualPriceCop?: number;
  /** Máximo de links activos (inclusivo); null = ilimitado. */
  maxActiveLinks: number | null;
  /** Máximo de suscriptores activos (inclusivo); null = ilimitado. */
  maxActiveSubscribers: number | null;
  /** Tope de monto cobrado al mes (inclusivo); null = sin tope. */
  maxMonthlyCop: number | null;
  /** Meses de historial visibles; null = completo. */
  historyMonths: number | null;
  /** Plazos de liberación que el plan permite elegir. */
  releaseTerms: readonly ReleaseTerm[];
  customBranding: boolean;
  csvExport: boolean;
  emailReminders: boolean;
  teamSeats: number | null;
  multiBrand: boolean;
  support: "correo" | "whatsapp" | "whatsapp_prioritario" | "dedicado";
}

export const LOTUS_PLANS: readonly LotusPlan[] = [
  {
    id: "gratis", nombre: "Gratis", priceCop: 0,
    maxActiveLinks: 3, maxActiveSubscribers: 25, maxMonthlyCop: 2_000_000, historyMonths: 3,
    releaseTerms: ["t14"], customBranding: false, csvExport: false, emailReminders: false,
    teamSeats: 1, multiBrand: false, support: "correo",
  },
  {
    id: "premium", nombre: "Premium", priceCop: 29_900, annualPriceCop: 299_000,
    maxActiveLinks: null, maxActiveSubscribers: 300, maxMonthlyCop: 15_000_000, historyMonths: null,
    releaseTerms: ["t0", "t7", "t14"], customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: 1, multiBrand: false, support: "whatsapp",
  },
  {
    id: "pro", nombre: "Pro", priceCop: 79_900, annualPriceCop: 799_000,
    maxActiveLinks: null, maxActiveSubscribers: null, maxMonthlyCop: 60_000_000, historyMonths: null,
    releaseTerms: ["t0", "t7", "t14"], customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: 5, multiBrand: true, support: "whatsapp_prioritario",
  },
  {
    id: "a_medida", nombre: "A medida", priceCop: null,
    maxActiveLinks: null, maxActiveSubscribers: null, maxMonthlyCop: null, historyMonths: null,
    releaseTerms: ["t0", "t7", "t14"], customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: null, multiBrand: true, support: "dedicado",
  },
];

/**
 * Beta (sandbox): nadie paga, y todos operan con los límites del plan Premium.
 * Quien consulte límites mientras BETA_FREE sea true debe usar BETA_EFFECTIVE_PLAN.
 */
export const BETA_FREE = true;
export const BETA_EFFECTIVE_PLAN: PlanId = "premium";

export function getPlan(id: PlanId): LotusPlan {
  return LOTUS_PLANS.find((p) => p.id === id) ?? LOTUS_PLANS[0];
}

/** Plan que corresponde a un monto cobrado al mes (límite superior inclusivo). */
export function planForMonthlyVolume(monthlyCop: number): LotusPlan {
  for (const plan of LOTUS_PLANS) {
    if (plan.maxMonthlyCop === null || monthlyCop <= plan.maxMonthlyCop) return plan;
  }
  return LOTUS_PLANS[LOTUS_PLANS.length - 1];
}

/** Plazos de liberación que permite el plan. */
export function allowedReleaseTerms(planId: PlanId): readonly ReleaseTerm[] {
  return getPlan(planId).releaseTerms;
}

/** Plazo efectivo: el pedido si el plan lo permite; si no, el más largo permitido (Gratis → siempre t14). */
export function effectiveReleaseTerm(planId: PlanId, wanted: ReleaseTerm): ReleaseTerm {
  const allowed = allowedReleaseTerms(planId);
  if (allowed.includes(wanted)) return wanted;
  const order: ReleaseTerm[] = ["t0", "t7", "t14"];
  return [...allowed].sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
}

export interface PlanLimitCheck {
  allowed: boolean;
  limit: number | null;
  used: number;
  /** true al llegar al 80 % del tope (contando el que se va a crear). */
  warn: boolean;
}

/**
 * Verifica si el plan permite crear UN link o alta de suscriptor más.
 * Solo aplica a crear links o altas nuevas: NO detiene cobros de suscripciones existentes.
 */
export function checkPlanLimit(planId: PlanId, kind: "link" | "subscriber", currentActive: number): PlanLimitCheck {
  const plan = getPlan(planId);
  const limit = kind === "link" ? plan.maxActiveLinks : plan.maxActiveSubscribers;
  return {
    allowed: limit === null || currentActive < limit,
    limit,
    used: currentActive,
    warn: limit !== null && currentActive + 1 >= Math.ceil(limit * 0.8),
  };
}

/**
 * Indica si el volumen cobrado en el mes supera el tope del plan. El mes de gracia
 * (no actuar a la primera vez que se supera) lo maneja quien llama; esta función solo compara.
 */
export function monthlyVolumeStatus(planId: PlanId, monthlyCop: number): { overLimit: boolean; limit: number | null } {
  const limit = getPlan(planId).maxMonthlyCop;
  return { overLimit: limit !== null && monthlyCop > limit, limit };
}

/** Modelo alterno «por_cobro»: 1,5 % + $300 COP por cuota aprobada. */
export const PER_CHARGE_FEE = { percentBps: 150, fixedCop: 300 } as const;

export function perChargeLotusFee(amountCop: number): number {
  if (!Number.isSafeInteger(amountCop) || amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  return Math.floor((amountCop * PER_CHARGE_FEE.percentBps + 5_000) / 10_000) + PER_CHARGE_FEE.fixedCop;
}

/** Comisión de Lotus por cuota: 0 con el modelo «plan» (se cobra la suscripción, no cada cobro). */
export function lotusFeePerCharge(amountCop: number, model: BillingModel = ACTIVE_BILLING_MODEL): number {
  return model === "por_cobro" ? perChargeLotusFee(amountCop) : 0;
}

export interface ChargeBreakdown {
  amountCop: number;
  gatewayFeeCop: number;
  lotusFeeCop: number;
  totalFeeCop: number;
  netCop: number;
}

/** Desglose de un cobro: comisión estimada de la pasarela (según plazo) + Lotus (si aplica) y neto. */
export function chargeBreakdown(
  amountCop: number,
  opts: { model?: BillingModel; term?: ReleaseTerm } = {},
): ChargeBreakdown {
  const { model = ACTIVE_BILLING_MODEL, term = "t0" } = opts;
  const gatewayFeeCop = mpFeeEstimate(amountCop, term);
  const lotusFeeCop = lotusFeePerCharge(amountCop, model);
  const totalFeeCop = gatewayFeeCop + lotusFeeCop;
  return { amountCop, gatewayFeeCop, lotusFeeCop, totalFeeCop, netCop: amountCop - totalFeeCop };
}
