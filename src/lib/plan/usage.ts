// Uso del comercio frente a su plan (B-23). Puro: se prueba con node --experimental-strip-types.

import { LOTUS_PLANS, getPlan, monthlyVolumeStatus, type PlanId } from "../payments/billing.ts";

/** Definiciones de «activo»: las mismas que usa el SQL de `lotus_plan_usage` y el panel de links/suscriptores. */
export const ACTIVE_LINK_STATUS = "activo";
export const LIVE_SUBSCRIPTION_STATUSES = ["activa", "pendiente"] as const;

export interface PlanUsage {
  activeLinks: number;
  activeSubscribers: number;
  /** COP cobrados (aprobados) en el mes calendario de America/Bogota. */
  monthCollectedCop: number;
}

/** Fila de `lotus_plan_usage` (o su primer elemento) → uso, o null si no es válida. */
export function parseUsageRow(data: unknown): PlanUsage | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const n = (v: unknown) => (v === null || v === undefined ? NaN : Number(v));
  const usage = { activeLinks: n(r.active_links), activeSubscribers: n(r.active_subscribers), monthCollectedCop: n(r.month_collected_cop) };
  return Object.values(usage).every((v) => Number.isSafeInteger(v) && v >= 0) ? usage : null;
}

export type MeterLevel = "ok" | "warn" | "full" | "unlimited";

export interface Meter {
  key: "links" | "subscribers" | "monthly";
  label: string;
  used: number;
  limit: number | null;
  /** 0–100 (tope en 100); null si no hay tope. */
  percent: number | null;
  level: MeterLevel;
}

export function meterLevel(used: number, limit: number | null): MeterLevel {
  if (limit === null) return "unlimited";
  if (used >= limit) return "full";
  return used >= Math.ceil(limit * 0.8) ? "warn" : "ok";
}

export function usageMeters(planId: PlanId, usage: PlanUsage): Meter[] {
  const plan = getPlan(planId);
  const make = (key: Meter["key"], label: string, used: number, limit: number | null): Meter => ({
    key, label, used, limit,
    percent: limit === null ? null : Math.min(100, Math.round((used / limit) * 100)),
    level: meterLevel(used, limit),
  });
  return [
    make("links", "Links activos", usage.activeLinks, plan.maxActiveLinks),
    make("subscribers", "Suscriptores activos", usage.activeSubscribers, plan.maxActiveSubscribers),
    make("monthly", "Cobrado este mes", usage.monthCollectedCop, plan.maxMonthlyCop),
  ];
}

/** Primer plan (de menor a mayor) cuyos topes cubren el uso actual. */
export function planForUsage(usage: PlanUsage): PlanId {
  const fits = (used: number, limit: number | null) => limit === null || used <= limit;
  const plan = LOTUS_PLANS.find((p) =>
    fits(usage.activeLinks, p.maxActiveLinks) && fits(usage.activeSubscribers, p.maxActiveSubscribers) && fits(usage.monthCollectedCop, p.maxMonthlyCop));
  return (plan ?? LOTUS_PLANS[LOTUS_PLANS.length - 1]).id;
}

/** Aviso de monto mensual: mes de gracia, solo se informa (nada se bloquea). */
export function monthlyNotice(planId: PlanId, monthCollectedCop: number): "over" | "none" {
  return monthlyVolumeStatus(planId, monthCollectedCop).overLimit ? "over" : "none";
}
