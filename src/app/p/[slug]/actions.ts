"use server";

import { redirect } from "next/navigation";
import { parseCheckout, type PayerFieldErrors } from "@/lib/checkout/payer";
import { subscribeToLink } from "@/lib/checkout/subscribe";
import { isWellFormedSlug } from "@/lib/links/public";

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

  const result = await subscribeToLink(slug, parsed.value);
  if (!result.ok) return { values, error: result.error };
  redirect(`/s/${result.token}?nueva=1`);
}
