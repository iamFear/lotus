"use server";

import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/links/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { parsePayoutAccount, type PayoutAccountErrors } from "@/lib/payouts/bank";

export interface SettlementFormState {
  error?: string;
  ok?: boolean;
  fieldErrors?: PayoutAccountErrors;
  /** Solo valores no sensibles: el documento y el número de cuenta NUNCA se devuelven al navegador. */
  values?: { holderName: string; documentType: string; bankName: string; accountType: string };
}

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.slice(0, 200) : "");

/**
 * Guarda los datos de liquidación (B-16). El comercio no tiene permiso de escritura sobre la tabla:
 * la sesión se valida aquí y el servidor escribe con service role, solo para SU propio user_id.
 */
export async function saveSettlementAction(_prev: SettlementFormState, form: FormData): Promise<SettlementFormState> {
  const raw = {
    holderName: str(form.get("holderName")), documentType: str(form.get("documentType")),
    documentNumber: str(form.get("documentNumber")), bankName: str(form.get("bankName")),
    accountType: str(form.get("accountType")), accountNumber: str(form.get("accountNumber")),
  };
  const values = { holderName: raw.holderName, documentType: raw.documentType, bankName: raw.bankName, accountType: raw.accountType };
  const parsed = parsePayoutAccount(raw);
  if (!parsed.ok) return { values, fieldErrors: parsed.errors };

  const { userId } = await requireMerchant();
  const admin = getSupabaseAdmin();
  if (!admin) return { values, error: "Guardar datos de liquidación no está habilitado en este entorno." };

  const v = parsed.value;
  const { error } = await admin.from("merchant_payout_accounts").upsert({
    user_id: userId, holder_name: v.holderName, document_type: v.documentType, document_number: v.documentNumber,
    bank_name: v.bankName, account_type: v.accountType, account_number: v.accountNumber,
  }, { onConflict: "user_id" });
  if (error) return { values, error: "No pudimos guardar tus datos. Revísalos e inténtalo de nuevo." };

  revalidatePath("/dashboard/ajustes");
  return { ok: true, values };
}
