// Validación de los datos del pagador en el checkout público. Solo nombre, correo y celular
// (opcional): Lotus no pide ni recibe datos de tarjeta.
import { normalizeColombianMobile, normalizeEmail } from "../auth/validation.ts";
import type { PayerInfo } from "../payments/provider.ts";

export type PayerFieldErrors = Partial<Record<"name" | "email" | "phone" | "terms", string>>;

export interface CheckoutInput {
  payer: PayerInfo;
  simulate?: "aprobado" | "rechazado";
  /** Solo Mercado Pago: token de un solo uso del formulario seguro. */
  cardToken?: string;
  /** Solo Mercado Pago: uuid del intento (idempotencia). */
  attemptKey?: string;
}

/** Lo que el navegador envía con el formulario seguro de Mercado Pago: nunca número ni CVV. */
export interface CardCheckoutPayload {
  name: string; email: string; phone: string; terms: boolean; website: string;
  cardToken: string; attemptKey: string;
}

/** Reutiliza las mismas reglas del formulario clásico sobre el payload del Brick. */
export function parseCardCheckout(p: Partial<CardCheckoutPayload>):
  | { ok: true; value: CheckoutInput }
  | { ok: false; errors: PayerFieldErrors } {
  const form = new FormData();
  form.set("name", typeof p.name === "string" ? p.name : "");
  form.set("email", typeof p.email === "string" ? p.email : "");
  form.set("phone", typeof p.phone === "string" ? p.phone : "");
  if (p.terms === true) form.set("terms", "on");
  const parsed = parseCheckout(form);
  if (!parsed.ok) return parsed;
  return { ok: true, value: { ...parsed.value, cardToken: p.cardToken, attemptKey: p.attemptKey } };
}

const NAME_RE = /^\p{L}[\p{L}\p{M}' .-]{0,119}$/u;

const clean = (v: FormDataEntryValue | null) =>
  (typeof v === "string" ? v : "").normalize("NFC").replace(/\s+/g, " ").trim();

export function parseCheckout(form: FormData):
  | { ok: true; value: CheckoutInput }
  | { ok: false; errors: PayerFieldErrors } {
  const errors: PayerFieldErrors = {};

  const name = clean(form.get("name"));
  if (!NAME_RE.test(name)) errors.name = "Ingresa tu nombre completo (solo letras).";

  const email = normalizeEmail(clean(form.get("email")));
  if (!email) errors.email = "Ingresa un correo válido.";

  const rawPhone = clean(form.get("phone"));
  const phone = rawPhone ? normalizeColombianMobile(rawPhone) : null;
  if (rawPhone && !phone) errors.phone = "Ingresa un celular colombiano de 10 dígitos (ej. 300 123 4567) o déjalo vacío.";

  if (form.get("terms") !== "on") errors.terms = "Debes aceptar las condiciones y el tratamiento de tus datos para continuar.";

  if (Object.keys(errors).length) return { ok: false, errors };

  const sim = form.get("simulate");
  return {
    ok: true,
    value: {
      payer: { name, email: email!, phone },
      simulate: sim === "rechazado" ? "rechazado" : sim === "aprobado" ? "aprobado" : undefined,
    },
  };
}
