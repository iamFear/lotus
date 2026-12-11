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
  /** Comisión de Lotus sobre cada cobro aprobado, en puntos básicos (100 = 1 %). Distinta de la de Mercado Pago. */
  lotusFeeBps: number;
  /** Meses de historial visibles; null = completo. */
  historyMonths: number | null;
  /** Cuándo puede retirar el comercio. No cambia la comisión: todos pagan la tarifa del mismo día. */
  releaseTerm: ReleaseTerm;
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
    maxActiveLinks: 1, maxActiveSubscribers: null, maxMonthlyCop: 2_000_000, lotusFeeBps: 100, historyMonths: 3,
    releaseTerm: "t14", customBranding: false, csvExport: false, emailReminders: false,
    teamSeats: 1, multiBrand: false, support: "correo",
  },
  {
    id: "premium", nombre: "Premium", priceCop: 29_900, annualPriceCop: 299_000,
    maxActiveLinks: null, maxActiveSubscribers: 300, maxMonthlyCop: 15_000_000, lotusFeeBps: 0, historyMonths: null,
    releaseTerm: "t0", customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: 1, multiBrand: false, support: "whatsapp",
  },
  {
    id: "pro", nombre: "Pro", priceCop: 79_900, annualPriceCop: 799_000,
    maxActiveLinks: null, maxActiveSubscribers: null, maxMonthlyCop: 60_000_000, lotusFeeBps: 0, historyMonths: null,
    releaseTerm: "t0", customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: 5, multiBrand: true, support: "whatsapp_prioritario",
  },
  {
    id: "a_medida", nombre: "A medida", priceCop: null,
    maxActiveLinks: null, maxActiveSubscribers: null, maxMonthlyCop: null, lotusFeeBps: 0, historyMonths: null,
    releaseTerm: "t0", customBranding: true, csvExport: true, emailReminders: true,
    teamSeats: null, multiBrand: true, support: "dedicado",
  },
];

/**
 * Beta (sandbox): nadie paga, y todos operan con los límites del plan Premium.
 * Quien consulte límites mientras BETA_FREE sea true debe usar BETA_EFFECTIVE_PLAN.
 */
export const BETA_FREE = true;
export const BETA_EFFECTIVE_PLAN: PlanId = "premium";

/**
 * Plan REAL del comercio para cobrar comisiones. Nunca el plan que un administrador simula en su cuenta:
 * simular sirve para probar límites, no cambia lo que se cobra. En la beta es BETA_EFFECTIVE_PLAN (Premium → 0 %).
 * Cuando exista el plan contratado por comercio, este es el único punto que cambia.
 */
export function realPlanId(): PlanId {
  return BETA_EFFECTIVE_PLAN;
}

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

/** Plazo de retiro del plan: Gratis a 14 días; Premium, Pro y A medida el mismo día. */
export function releaseTermForPlan(planId: PlanId): ReleaseTerm {
  return getPlan(planId).releaseTerm;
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

/**
 * Comisión de Lotus del plan sobre un cobro aprobado, en COP enteros (0 si el plan no cobra).
 * Un solo redondeo al peso (mitades hacia arriba), sin fijo: round(monto × bps / 10.000).
 */
export function lotusFeeForPlan(planId: PlanId, amountCop: number): number {
  const bps = getPlan(planId).lotusFeeBps;
  if (bps === 0) return 0;
  if (!Number.isSafeInteger(amountCop) || amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  return Math.floor((amountCop * bps + 5_000) / 10_000);
}

export interface ChargeBreakdown {
  amountCop: number;
  gatewayFeeCop: number;
  lotusFeeCop: number;
  totalFeeCop: number;
  netCop: number;
}

/**
 * Desglose de un cobro: comisión estimada de la pasarela (única, tarifa del mismo día) + comisión de Lotus
 * (con el modelo «plan», la del plan REAL; con el alterno «por_cobro», la de 1,5 % + $300, sin sumar las dos) y neto.
 */
export function chargeBreakdown(
  amountCop: number,
  opts: { model?: BillingModel; planId?: PlanId } = {},
): ChargeBreakdown {
  const { model = ACTIVE_BILLING_MODEL, planId = realPlanId() } = opts;
  const gatewayFeeCop = mpFeeEstimate(amountCop);
  const lotusFeeCop = model === "por_cobro" ? lotusFeePerCharge(amountCop, model) : lotusFeeForPlan(planId, amountCop);
  const totalFeeCop = gatewayFeeCop + lotusFeeCop;
  return { amountCop, gatewayFeeCop, lotusFeeCop, totalFeeCop, netCop: amountCop - totalFeeCop };
}
