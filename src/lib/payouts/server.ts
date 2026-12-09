import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments";
import { isAdmin, payoutAccountRequired } from "./admin";
import { effectiveReleaseDays } from "./plan";

/** Columnas NO sensibles de merchant_payout_accounts: la base no deja pedir documento ni número de cuenta. */
export const ACCOUNT_COLUMNS = "holder_name, document_type, bank_name, account_type, account_last4, updated_at";

export interface PayoutAccountView {
  holder_name: string;
  document_type: string;
  bank_name: string;
  account_type: string;
  account_last4: string;
  updated_at: string;
}

export interface BalanceView {
  total_cop: number;
  available_cop: number;
  in_transit_cop: number;
  paid_out_cop: number;
  approved_charges_cop: number;
  fees_cop: number;
  withholding_cop: number;
}

export interface PayoutView { id: string; amount_cop: number; reference: string; created_at: string }

export async function loadPayoutAccount(sb: SupabaseClient): Promise<PayoutAccountView | null> {
  const { data } = await sb.from("merchant_payout_accounts").select(ACCOUNT_COLUMNS).maybeSingle();
  return (data as PayoutAccountView | null) ?? null;
}

export async function loadBalance(sb: SupabaseClient, userId: string): Promise<BalanceView | null> {
  const { data, error } = await sb.rpc("lotus_merchant_balance", { p_user_id: userId, p_release_days: effectiveReleaseDays() });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return null;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    total_cop: n(row.total_cop), available_cop: n(row.available_cop), in_transit_cop: n(row.in_transit_cop),
    paid_out_cop: n(row.paid_out_cop), approved_charges_cop: n(row.approved_charges_cop),
    fees_cop: n(row.fees_cop), withholding_cop: n(row.withholding_cop),
  };
}

export async function loadPayouts(sb: SupabaseClient): Promise<PayoutView[]> {
  const { data } = await sb.from("payouts").select("id, amount_cop, reference, created_at")
    .order("created_at", { ascending: false }).limit(100);
  return ((data ?? []) as PayoutView[]).map((p) => ({ ...p, amount_cop: Number(p.amount_cop) }));
}

/**
 * B-16: crear o activar un link exige datos de liquidación, salvo con el proveedor `mock`.
 * Devuelve true si se puede continuar.
 */
export async function merchantMayActivateLinks(sb: SupabaseClient): Promise<boolean> {
  let providerId = "mock";
  try {
    providerId = getPaymentProvider().id;
  } catch {
    // Proveedor mal configurado: se trata como real (exige datos) en vez de saltarse la regla.
    providerId = "desconocido";
  }
  if (!payoutAccountRequired(providerId)) return true;
  const { data } = await sb.from("merchant_payout_accounts").select("user_id").maybeSingle();
  return !!data;
}

/** Solo administradores: cualquier otro usuario (o sin sesión) recibe 404. Devuelve el id y el cliente con service role. */
export async function requireAdminOr404() {
  const sb = await getSupabaseServer();
  if (!sb) notFound();
  const { data } = await sb.auth.getUser(); // valida contra Auth, no solo la cookie
  if (!data.user || !isAdmin(data.user.id)) notFound();
  const admin = getSupabaseAdmin();
  return { adminId: data.user.id, admin };
}
