"use server";

import { redirect } from "next/navigation";
import { parseCardCheckout, parseCheckout, type PayerFieldErrors } from "@/lib/checkout/payer";
import { subscribeToLink } from "@/lib/checkout/subscribe";
import { isWellFormedSlug } from "@/lib/links/public";
import { guardRate, RATE_LIMIT_MESSAGE } from "@/lib/security/guard";

export interface CheckoutState {
  error?: string;
  fieldErrors?: PayerFieldErrors;
  values?: Record<string, string>;
}

const FIELDS = ["name", "email", "phone"] as const;

export async function subscribeAction(slug: string, _prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(form.get(k) ?? "").slice(0, 254)]));
  if (!isWellFormedSlug(slug)) return { values, error: "Este link ya no está disponible." };

  // Trampa para bots: un campo oculto que una persona nunca llena.
  if (String(form.get("website") ?? "") !== "") return { values, error: "No pudimos procesar tu suscripción. Inténtalo de nuevo." };

  const parsed = parseCheckout(form);
  if (!parsed.ok) return { values, fieldErrors: parsed.errors };

  // B-27 (b): por IP y por link, antes de tocar la base de cobros o la pasarela.
  const rate = await guardRate("checkout", { link: slug });
  if (!rate.allowed) return { values, error: RATE_LIMIT_MESSAGE };

  const result = await subscribeToLink(slug, parsed.value);
  if (!result.ok) return { values, error: result.error };
  redirect(`/s/${result.token}?nueva=1`);
}

/** Resultado para el formulario de tarjeta (Mercado Pago). Nunca incluye datos de tarjeta. */
export type CardCheckoutResult =
  | { status: "approved"; url: string }
  | { status: "pending"; url: string }
  | { status: "rejected"; error: string; fieldErrors?: PayerFieldErrors; retry: "new" | "same" }
  | { status: "error"; error: string; fieldErrors?: PayerFieldErrors; retry: "new" | "same" };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * B-18/B-19: recibe SOLO el token de un solo uso de la tarjeta (más los datos del pagador). Los
 * importes no viajan: salen del link guardado. Se llama desde el callback del Card Payment Brick,
 * por eso devuelve un resultado en vez de redirigir.
 */
export async function subscribeWithCardAction(slug: string, payload: unknown): Promise<CardCheckoutResult> {
  if (!isWellFormedSlug(slug)) return { status: "error", error: "Este link ya no está disponible.", retry: "same" };
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;

  if (str(p.website, 200) !== "") return { status: "error", error: "No pudimos procesar tu suscripción. Inténtalo de nuevo.", retry: "new" };

  const parsed = parseCardCheckout({
    name: str(p.name, 254), email: str(p.email, 254), phone: str(p.phone, 40), terms: p.terms === true,
    cardToken: str(p.cardToken, 200), attemptKey: str(p.attemptKey, 64),
  });
  if (!parsed.ok) return { status: "error", error: "Revisa los datos marcados y vuelve a intentarlo.", fieldErrors: parsed.errors, retry: "same" };

  // B-27 (b): por IP y por link. Frena las pruebas masivas de tarjetas antes de llamar a la pasarela.
  const rate = await guardRate("checkout", { link: slug });
  if (!rate.allowed) return { status: "error", error: RATE_LIMIT_MESSAGE, retry: "same" };

  const result = await subscribeToLink(slug, parsed.value);
  if (!result.ok) return { status: result.retry === "new" ? "rejected" : "error", error: result.error, retry: result.retry ?? "same" };
  return { status: result.pending ? "pending" : "approved", url: `/s/${result.token}?nueva=1` };
}
