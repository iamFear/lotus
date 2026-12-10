import type { SupabaseClient } from "@supabase/supabase-js";
import { isFrequency, monthlyEquivalent, type Frequency, type LinkStatus } from "./model";

// Lecturas del comercio para las pantallas de links y suscriptores. Todas bajo RLS (cliente con la
// sesión del usuario): aunque se pidiera un id ajeno, la base no devuelve filas.

export interface LinkRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  amount_cop: number;
  frequency: Frequency;
  installments: number | null;
  total_cop: number | null;
  status: LinkStatus;
  created_at: string;
}

export interface SubscriptionRow {
  id: string;
  link_id: string;
  payer_name: string;
  payer_email: string;
  payer_phone: string | null;
  status: "pendiente" | "activa" | "completada" | "cancelada";
  amount_cop: number;
  frequency: Frequency;
  installments: number | null;
  charges_paid: number;
  started_at: string;
  next_charge_at: string | null;
  cancelled_at: string | null;
  /** Se pidió cancelar y el proveedor aún no lo confirmó (B-21). */
  cancel_requested_at: string | null;
  provider: string;
  provider_ref: string | null;
}

export interface ChargeRow {
  id: string;
  subscription_id: string;
  link_id: string;
  installment_no: number;
  status: "pendiente" | "aprobada" | "fallida" | "reembolsada";
  amount_cop: number;
  fee_cop: number;
  net_cop: number;
  paid_at: string | null;
  created_at: string;
}

export const LINK_COLUMNS = "id, slug, title, description, amount_cop, frequency, installments, total_cop, status, created_at";
export const SUB_COLUMNS =
  "id, link_id, payer_name, payer_email, payer_phone, status, amount_cop, frequency, installments, charges_paid, started_at, next_charge_at, cancelled_at, cancel_requested_at, provider, provider_ref";
export const CHARGE_COLUMNS = "id, subscription_id, link_id, installment_no, status, amount_cop, fee_cop, net_cop, paid_at, created_at";

const valid = <T extends { frequency: string }>(rows: T[] | null): T[] => (rows ?? []).filter((r) => isFrequency(r.frequency));

export async function loadLinks(sb: SupabaseClient): Promise<LinkRow[]> {
  const { data } = await sb.from("payment_links").select(LINK_COLUMNS).order("created_at", { ascending: false })
    .overrideTypes<LinkRow[], { merge: false }>();
  return valid(data);
}

export async function loadSubscriptions(sb: SupabaseClient, opts: { linkId?: string; limit?: number } = {}): Promise<SubscriptionRow[]> {
  let q = sb.from("subscriptions").select(SUB_COLUMNS).order("started_at", { ascending: false }).limit(opts.limit ?? 1000);
  if (opts.linkId) q = q.eq("link_id", opts.linkId);
  const { data } = await q.overrideTypes<SubscriptionRow[], { merge: false }>();
  return valid(data);
}

export async function loadApprovedCharges(sb: SupabaseClient, opts: { linkId?: string; limit?: number } = {}): Promise<ChargeRow[]> {
  let q = sb.from("charges").select(CHARGE_COLUMNS).eq("status", "aprobada").order("created_at", { ascending: false }).limit(opts.limit ?? 5000);
  if (opts.linkId) q = q.eq("link_id", opts.linkId);
  const { data } = await q.overrideTypes<ChargeRow[], { merge: false }>();
  return data ?? [];
}

export interface Rollup {
  /** Suscripciones activas. */
  active: number;
  /** Ingreso mensual recurrente estimado: suma de la cuota equivalente a un mes de cada activa. */
  mrr: number;
  /** Cobrado bruto, comisión y neto de las cuotas aprobadas. */
  gross: number;
  fees: number;
  net: number;
  charges: number;
}

export function rollup(subs: Pick<SubscriptionRow, "status" | "amount_cop" | "frequency">[], charges: Pick<ChargeRow, "amount_cop" | "fee_cop" | "net_cop">[]): Rollup {
  const live = subs.filter((s) => s.status === "activa");
  return {
    active: live.length,
    mrr: live.reduce((a, s) => a + monthlyEquivalent({ amountCop: Number(s.amount_cop), frequency: s.frequency }), 0),
    gross: charges.reduce((a, c) => a + Number(c.amount_cop), 0),
    fees: charges.reduce((a, c) => a + Number(c.fee_cop), 0),
    net: charges.reduce((a, c) => a + Number(c.net_cop), 0),
    charges: charges.length,
  };
}
