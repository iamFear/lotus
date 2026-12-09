"use server";

import { revalidatePath } from "next/cache";
import { requireAdminOr404 } from "@/lib/payouts/server";
import { effectiveReleaseDays } from "@/lib/payouts/plan";
import { parseCop } from "@/lib/links/model";

export interface PayoutFormState { error?: string; ok?: string; fieldErrors?: { amount?: string; reference?: string } }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERRORS: [string, string][] = [
  ["amount_exceeds_available", "El monto es mayor que el saldo disponible del comercio."],
  ["invalid_amount", "Escribe un monto mayor a $0."],
  ["invalid_reference", "Escribe la referencia de la transferencia."],
  ["idempotency_key_conflict", "Este envío ya se usó con otro comercio. Recarga la página."],
];

/**
 * «Marcar como transferido». Vuelve a verificar que quien llama es administrador (la página no basta:
 * una acción es un endpoint). La clave de idempotencia nace al renderizar el formulario: reenviarlo
 * (doble clic, reintento de red) devuelve la misma liquidación en vez de crear otra.
 */
export async function recordPayoutAction(_prev: PayoutFormState, form: FormData): Promise<PayoutFormState> {
  const { adminId, admin } = await requireAdminOr404();
  const merchantId = form.get("merchantId");
  const attemptId = form.get("attemptId");
  if (typeof merchantId !== "string" || !UUID_RE.test(merchantId) || typeof attemptId !== "string" || !UUID_RE.test(attemptId)) {
    return { error: "Solicitud inválida. Recarga la página." };
  }
  const amount = parseCop(form.get("amount"));
  const reference = String(form.get("reference") ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const fieldErrors: NonNullable<PayoutFormState["fieldErrors"]> = {};
  if (amount === null || amount <= 0) fieldErrors.amount = "Escribe un monto en pesos, mayor a $0.";
  if (reference.length < 1 || reference.length > 120 || /[\u0000-\u001f\u007f]/.test(reference)) fieldErrors.reference = "Escribe la referencia (hasta 120 caracteres).";
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  if (!admin) return { error: "El servicio de liquidación no está habilitado en este entorno." };

  const { error } = await admin.rpc("lotus_record_payout", {
    p_user_id: merchantId,
    p_amount_cop: amount,
    p_reference: reference,
    p_idempotency_key: `${merchantId}:${attemptId}`,
    p_admin_id: adminId,
    p_release_days: effectiveReleaseDays(),
  });
  if (error) return { error: ERRORS.find(([k]) => error.message.includes(k))?.[1] ?? "No pudimos registrar la liquidación. Inténtalo de nuevo." };

  revalidatePath("/admin/liquidaciones");
  return { ok: "Liquidación registrada." };
}
