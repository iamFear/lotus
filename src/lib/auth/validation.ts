// Validación de datos de cuenta. Se usa en el servidor (autoridad) y en el cliente (ayuda).
// La base de datos repite estas reglas como restricciones (supabase/migrations/).

export interface RegisterInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string; // normalizado: +573XXXXXXXXX
  businessName: string;
  password: string;
}

export type FieldErrors = Partial<Record<keyof RegisterInput, string>>;

const NAME_RE = /^\p{L}[\p{L}\p{M}' .-]{0,79}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // límite de bcrypt en bytes

const clean = (v: FormDataEntryValue | null) =>
  (typeof v === "string" ? v : "").normalize("NFC").replace(/\s+/g, " ").trim();

/** Acepta "300 123 4567", "+57 300 123 4567", "573001234567"… y devuelve "+573001234567" o null. */
export function normalizeColombianMobile(raw: string): string | null {
  let d = raw.replace(/[\s().-]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.length === 12 && d.startsWith("57")) d = d.slice(2);
  return /^3\d{9}$/.test(d) ? `+57${d}` : null;
}

export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) && !CONTROL_RE.test(e) ? e : null;
}

export function parseRegister(form: FormData):
  | { ok: true; value: RegisterInput }
  | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const firstName = clean(form.get("firstName"));
  const lastName = clean(form.get("lastName"));
  const businessName = clean(form.get("businessName"));
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";

  if (!NAME_RE.test(firstName)) errors.firstName = "Ingresa tu nombre (solo letras, hasta 80 caracteres).";
  if (!NAME_RE.test(lastName)) errors.lastName = "Ingresa tu apellido (solo letras, hasta 80 caracteres).";
  const email = normalizeEmail(clean(form.get("email")));
  if (!email) errors.email = "Ingresa un correo válido.";
  const phone = normalizeColombianMobile(clean(form.get("phone")));
  if (!phone) errors.phone = "Ingresa un celular colombiano de 10 dígitos (ej. 300 123 4567).";
  if (businessName.length > 120 || CONTROL_RE.test(businessName))
    errors.businessName = "El nombre del negocio es demasiado largo.";
  const pwErr = validatePassword(password);
  if (pwErr) errors.password = pwErr;

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { firstName, lastName, email: email!, phone: phone!, businessName, password },
  };
}

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX)
    return `La contraseña no puede superar ${PASSWORD_MAX} caracteres.`;
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return "Usa al menos una letra y un número.";
  return null;
}

/** Solo rutas internas: evita redirecciones abiertas tras confirmar el correo. */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  // Sin espacios, tabuladores, saltos de línea ni barras invertidas: el parser de URL los elimina o
  // los convierte y `/\t/evil.com` terminaría en `//evil.com`.
  if (/[\s\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const base = "http://lotus.invalid";
    const u = new URL(next, base);
    if (u.origin !== base) return fallback;
    const out = u.pathname + u.search;
    // `/a/..//evil.com` se normaliza a `//evil.com`, que sería otro origen.
    return out.startsWith("//") ? fallback : out;
  } catch {
    return fallback;
  }
}

/** Tope generoso: un token real de hCaptcha ronda los 2–4 KB. Cortarlo lo invalida (invalid-input-response). */
export const MAX_CAPTCHA_TOKEN_LENGTH = 16384;

/** Token de CAPTCHA tal cual lo envió el widget; vacío o desmesurado se trata como ausente (nunca se recorta). */
export function normalizeCaptchaToken(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  if (raw.length === 0 || raw.length > MAX_CAPTCHA_TOKEN_LENGTH) return undefined;
  return raw;
}
