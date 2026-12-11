"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { normalizeCaptchaToken, normalizeEmail, parseRegister, type FieldErrors } from "@/lib/auth/validation";
import { guardRate, RATE_LIMIT_MESSAGE } from "@/lib/security/guard";

export interface AuthState {
  error?: string;
  /** Valores enviados (sin contraseña) para no vaciar el formulario tras un error. */
  values?: Record<string, string>;
  fieldErrors?: FieldErrors;
  /** Registro correcto pero falta confirmar el correo. */
  checkEmail?: string;
}

const NOT_CONFIGURED = "El inicio de sesión no está configurado en este entorno. Usa la cuenta demo.";

// En producción la URL del enlace sale solo de la configuración, nunca de cabeceras del cliente.
async function siteOrigin(): Promise<string | null> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") return null;
  const h = await headers();
  return h.get("origin") ?? "http://localhost:3000";
}

// Token de hCaptcha (un solo uso). Supabase lo valida con el secreto configurado en Auth.
function captchaTokenOf(form: FormData): string | undefined {
  return normalizeCaptchaToken(form.get("captchaToken"));
}
const CAPTCHA_ERROR = "No pudimos verificar que eres una persona. Espera un momento y vuelve a intentarlo.";

const REGISTER_FIELDS = ["firstName", "lastName", "email", "phone", "businessName"] as const;
function echo(form: FormData) {
  return Object.fromEntries(REGISTER_FIELDS.map((k) => [k, String(form.get(k) ?? "").slice(0, 254)]));
}

export async function signUpAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const values = echo(form);
  const parsed = parseRegister(form);
  if (!parsed.ok) return { values, fieldErrors: parsed.errors };
  const { firstName, lastName, email, phone, businessName, password } = parsed.value;

  const supabase = await getSupabaseServer();
  if (!supabase) return { values, error: NOT_CONFIGURED };

  // B-27 (b): por IP y por correo. El mensaje no depende de si el correo existe.
  const rate = await guardRate("register", { email });
  if (!rate.allowed) return { values, error: RATE_LIMIT_MESSAGE };

  const origin = await siteOrigin();
  if (!origin) return { values, error: "El registro no está disponible: falta configurar la URL del sitio." };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      captchaToken: captchaTokenOf(form),
      emailRedirectTo: `${origin}/auth/callback`,
      data: { first_name: firstName, last_name: lastName, phone, business_name: businessName },
    },
  });

  if (error) {
    if (error.code === "captcha_failed") return { values, error: CAPTCHA_ERROR };
    if (error.code === "weak_password") return { values, fieldErrors: { password: "Esa contraseña es demasiado débil." } };
    if (error.status === 429 || error.code === "over_email_send_rate_limit")
      return { values, error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo." };
    return { values, error: "No pudimos crear la cuenta. Revisa los datos e inténtalo de nuevo." };
  }

  // Con confirmación de correo activa no hay sesión todavía. Si el correo ya existía, Supabase
  // responde igual (sin revelarlo): el mensaje es el mismo en ambos casos.
  if (!data.session) return { checkEmail: email };
  redirect("/dashboard");
}

export async function signInAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const rawEmail = String(form.get("email") ?? "").slice(0, 254);
  const values = { email: rawEmail };
  const email = normalizeEmail(rawEmail);
  const password = String(form.get("password") ?? "");
  if (!email || !password || password.length > 256) return { values, error: "Correo o contraseña incorrectos." };

  const supabase = await getSupabaseServer();
  if (!supabase) return { values, error: NOT_CONFIGURED };

  // B-27 (b): por IP y por correo (cuenten o no existan: el contador no distingue). Mismo mensaje en ambos casos.
  const rate = await guardRate("login", { email });
  if (!rate.allowed) return { values, error: RATE_LIMIT_MESSAGE };

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken: captchaTokenOf(form) },
  });
  if (error) {
    if (error.code === "captcha_failed") return { values, error: CAPTCHA_ERROR };
    if (error.code === "email_not_confirmed")
      return { values, error: "Confirma tu correo para entrar. Te enviamos un enlace al registrarte." };
    if (error.status === 429) return { values, error: "Demasiados intentos. Espera unos minutos." };
    return { values, error: "Correo o contraseña incorrectos." };
  }
  redirect("/dashboard");
}

export async function signOutAction() {
  const supabase = await getSupabaseServer();
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
