"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/links/server";
import { parseLinkInput, TITLE_MAX, type LinkFieldErrors } from "@/lib/links/model";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cancelSubscriptionById, chargeNextInstallment } from "@/lib/checkout/charges";
import { merchantMayActivateLinks } from "@/lib/payouts/server";
import { countActiveLinks, loadMerchantPlan } from "@/lib/plan/server";
import { decideNewLink, LINK_LIMIT_MESSAGE, PLAN_PAGE } from "@/lib/plan/limits";
import { getPlan } from "@/lib/payments/billing";
import { isPlanLinkLimitError } from "@/lib/plan/effective";
import type { SupabaseClient } from "@supabase/supabase-js";

const NEEDS_PAYOUT_ACCOUNT = "Antes de activar links registra tus datos de liquidación en Ajustes: ahí te enviaremos tu dinero.";

export interface LinkFormState {
  error?: string;
  /** Si hay, el error es por el límite del plan y la pantalla muestra un enlace a esa ruta. */
  planHref?: string;
  fieldErrors?: LinkFieldErrors;
  /** Valores enviados, para no vaciar el formulario tras un error. */
  values?: Record<string, string>;
}

const FIELDS = ["title", "description", "amount", "frequency", "duration", "installments"] as const;
const echo = (form: FormData): Record<string, string> =>
  Object.fromEntries(FIELDS.map((k) => [k, String(form.get(k) ?? "").slice(0, 600)]));

const PLAN_CHECK_FAILED = "No pudimos verificar los límites de tu plan. Inténtalo de nuevo en un momento.";

/**
 * B-23: ¿el comercio puede tener un link activo más? Se consulta en el servidor justo antes de escribir
 * (crear, duplicar o reactivar). Solo cuenta si el plan tiene tope de links; si no se puede contar, falla cerrado.
 */
async function linkLimitBlock(sb: SupabaseClient, userId: string): Promise<{ message: string; planHref?: string } | null> {
  const plan = await loadMerchantPlan(sb, userId);
  if (getPlan(plan.planId).maxActiveLinks === null) return null;
  const active = await countActiveLinks(sb, userId);
  if (active === null) return { message: PLAN_CHECK_FAILED };
  return decideNewLink(plan.planId, active).allowed ? null : { message: LINK_LIMIT_MESSAGE, planHref: PLAN_PAGE };
}

const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function createLinkAction(_prev: LinkFormState, form: FormData): Promise<LinkFormState> {
  const values = echo(form);
  const parsed = parseLinkInput(form);
  if (!parsed.ok) return { values, fieldErrors: parsed.errors };
  const { title, description, amountCop, frequency, installments } = parsed.value;

  const { sb, userId } = await requireMerchant();
  // B-16: con un proveedor real, un link solo se activa si el comercio registró dónde recibir su dinero.
  if (!(await merchantMayActivateLinks(sb))) return { values, error: NEEDS_PAYOUT_ACCOUNT };
  // B-23: límite de links activos del plan, en el servidor y pegado a la escritura.
  const blocked = await linkLimitBlock(sb, userId);
  if (blocked) return { values, error: blocked.message, planHref: blocked.planHref };
  // La base genera el slug aleatorio; si choca (muy improbable) se reintenta.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await sb
      .from("payment_links")
      .insert({ user_id: userId, title, description, amount_cop: amountCop, frequency, installments })
      .select("id")
      .single();
    if (!error) {
      revalidatePath("/dashboard/links");
      redirect(`/dashboard/links/${data.id}?nuevo=1`);
    }
    // B-27 (c): la base rechazó el alta por el tope del plan (otro envío simultáneo ganó la carrera): mismo diálogo.
    if (isPlanLinkLimitError(error)) return { values, error: LINK_LIMIT_MESSAGE, planHref: PLAN_PAGE };
    if (error.code !== "23505") return { values, error: "No pudimos crear el link. Revisa los datos e inténtalo de nuevo." };
  }
  return { values, error: "No pudimos crear el link. Inténtalo de nuevo." };
}

/** Pausar, reanudar o archivar. Archivar es definitivo para el público, pero conserva suscriptores e historial. */
export async function setLinkStatusAction(form: FormData): Promise<void> {
  const id = form.get("id");
  const status = form.get("status");
  if (!isUuid(id) || (status !== "activo" && status !== "pausado" && status !== "archivado")) return;
  const { sb, userId } = await requireMerchant();
  if (status === "activo" && !(await merchantMayActivateLinks(sb))) redirect("/dashboard/ajustes?falta=liquidacion");
  if (status === "activo") {
    // Reanudar (o reactivar) un link cuenta como un link activo más; si ya estaba activo no cambia nada.
    const { data: current } = await sb.from("payment_links").select("status").eq("id", id).maybeSingle();
    if (!current) return;
    if (current.status !== "activo") {
      const blocked = await linkLimitBlock(sb, userId);
      if (blocked) redirect(`/dashboard/links?limite=${blocked.planHref ? "links" : "error"}`);
    }
  }
  const { error: statusError } = await sb.from("payment_links").update({ status }).eq("id", id); // RLS: solo los suyos
  if (isPlanLinkLimitError(statusError)) redirect("/dashboard/links?limite=links"); // B-27 (c): tope aplicado por la base
  revalidatePath("/dashboard/links");
  revalidatePath(`/dashboard/links/${id}`);
}

/** Título y descripción son editables; valor, frecuencia y número de cobros no (los pagadores los aceptaron). */
export async function updateLinkTextAction(_prev: LinkFormState, form: FormData): Promise<LinkFormState> {
  const id = form.get("id");
  if (!isUuid(id)) return { error: "Link inválido." };
  const title = String(form.get("title") ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const description = String(form.get("description") ?? "").normalize("NFC").replace(/\r\n/g, "\n").trim();
  const fieldErrors: LinkFieldErrors = {};
  if (!title || title.length > TITLE_MAX) fieldErrors.title = `Escribe un nombre de hasta ${TITLE_MAX} caracteres.`;
  if (description.length > 500) fieldErrors.description = "Máximo 500 caracteres.";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values: { title, description } };

  const { sb } = await requireMerchant();
  const { error } = await sb.from("payment_links").update({ title, description: description || null }).eq("id", id);
  if (error) return { error: "No pudimos guardar los cambios.", values: { title, description } };
  revalidatePath(`/dashboard/links/${id}`);
  revalidatePath("/dashboard/links");
  return { values: { title, description } };
}

/** Copia las condiciones en un link nuevo (para cambiar valor, frecuencia o cuotas sin tocar a los suscriptores actuales). */
export async function duplicateLinkAction(form: FormData): Promise<void> {
  const id = form.get("id");
  if (!isUuid(id)) return;
  const { sb, userId } = await requireMerchant();
  if (!(await merchantMayActivateLinks(sb))) redirect("/dashboard/ajustes?falta=liquidacion");
  const blocked = await linkLimitBlock(sb, userId);
  if (blocked) redirect(`/dashboard/links?limite=${blocked.planHref ? "links" : "error"}`);
  const { data: src } = await sb
    .from("payment_links")
    .select("title, description, amount_cop, frequency, installments")
    .eq("id", id)
    .maybeSingle();
  if (!src) return;
  const suffix = " (copia)";
  const { data, error } = await sb
    .from("payment_links")
    .insert({
      user_id: userId,
      title: src.title.length + suffix.length > TITLE_MAX ? src.title.slice(0, TITLE_MAX - suffix.length) + suffix : src.title + suffix,
      description: src.description,
      amount_cop: src.amount_cop,
      frequency: src.frequency,
      installments: src.installments,
    })
    .select("id")
    .single();
  if (isPlanLinkLimitError(error)) redirect("/dashboard/links?limite=links"); // B-27 (c)
  if (error) return;
  revalidatePath("/dashboard/links");
  redirect(`/dashboard/links/${data.id}`);
}

// ---------- Suscriptores ----------

const SUB_COLUMNS = "id, status, amount_cop, frequency, installments, charges_paid, started_at, next_charge_at, provider, provider_ref, cancel_requested_at";

/** El comercio cancela una suscripción suya (RLS verifica la propiedad; el cambio lo hace el servidor). */
export async function cancelSubscriptionAction(form: FormData): Promise<void> {
  const id = form.get("id");
  if (!isUuid(id)) return;
  const { sb } = await requireMerchant();
  const { data: sub } = await sb.from("subscriptions").select(SUB_COLUMNS).eq("id", id).maybeSingle();
  const admin = getSupabaseAdmin();
  if (!sub || !admin) return;
  await cancelSubscriptionById(admin, sub);
  revalidatePath("/dashboard", "layout");
}

export interface ChargeActionState { error?: string; ok?: boolean }

/** Cobra la siguiente cuota con el proveedor de prueba (solo existe mientras el proveedor sea el mock). */
export async function simulateChargeAction(_prev: ChargeActionState, form: FormData): Promise<ChargeActionState> {
  const id = form.get("id");
  if (!isUuid(id)) return { error: "Suscripción inválida." };
  const { sb } = await requireMerchant();
  const { data: sub } = await sb.from("subscriptions").select(SUB_COLUMNS).eq("id", id).maybeSingle();
  const admin = getSupabaseAdmin();
  if (!sub) return { error: "No encontramos la suscripción." };
  if (!admin) return { error: "Los cobros de prueba no están habilitados en este entorno." };
  if (sub.provider !== "mock") return { error: "Solo se pueden simular cobros con el proveedor de prueba." };
  const result = await chargeNextInstallment(admin, sub, form.get("simulate") === "rechazado" ? "rechazado" : "aprobado");
  revalidatePath("/dashboard", "layout");
  return result.ok ? { ok: true } : { error: result.error };
}
