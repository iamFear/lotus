// Validación de los datos del pagador en el checkout público. Solo nombre, correo y celular
// (opcional): Lotus no pide ni recibe datos de tarjeta.
import { normalizeColombianMobile, normalizeEmail } from "../auth/validation.ts";
import type { PayerInfo } from "../payments/provider.ts";

export type PayerFieldErrors = Partial<Record<"name" | "email" | "phone" | "terms", string>>;

export interface CheckoutInput {
  payer: PayerInfo;
  simulate?: "aprobado" | "rechazado";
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
