// Reglas de destino del correo de confirmación (B-26). Puras: se prueban sin red ni base de datos.
//  * Sin RESEND_API_KEY no se envía nada (y no se reclama el envío: no consume intentos).
//  * Cobro de prueba (sandbox) con MAIL_SANDBOX_REDIRECT: TODO se redirige a esa dirección, con asunto «[PRUEBA] ».
//  * Cobro de prueba sin redirección: no se envía (jamás se escribe a un tercero con un cobro de mentira).
//  * Cobro real: al correo del suscriptor.
// Con MAIL_FROM en resend.dev, Resend solo entrega al correo de su propia cuenta: el envío real a terceros
// queda apagado hasta que haya un dominio verificado. Aquí no se intenta sortearlo.

export const DEFAULT_MAIL_FROM = "Lotus <onboarding@resend.dev>";
export const SANDBOX_SUBJECT_PREFIX = "[PRUEBA] ";

export interface MailEnv {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  MAIL_SANDBOX_REDIRECT?: string;
  /** Permite pasar `process.env` tal cual. */
  [key: string]: string | undefined;
}

export interface MailConfig {
  apiKey: string;
  from: string;
  sandboxRedirect: string | null;
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const clean = (v: string | undefined) => (typeof v === "string" ? v.trim() : "");

/** null = el correo está apagado (falta la llave). */
export function readMailConfig(env: MailEnv): MailConfig | null {
  const apiKey = clean(env.RESEND_API_KEY);
  if (!apiKey) return null;
  const redirect = clean(env.MAIL_SANDBOX_REDIRECT);
  return {
    apiKey,
    from: clean(env.MAIL_FROM) || DEFAULT_MAIL_FROM,
    sandboxRedirect: EMAIL_RE.test(redirect) ? redirect : null,
  };
}

export type Destination = { send: true; to: string; subjectPrefix: string } | { send: false; reason: "sin_llave" | "sandbox_sin_redireccion" | "sin_correo" };

export function resolveDestination(config: MailConfig | null, o: { sandbox: boolean; payerEmail: string }): Destination {
  if (!config) return { send: false, reason: "sin_llave" };
  if (o.sandbox) {
    return config.sandboxRedirect
      ? { send: true, to: config.sandboxRedirect, subjectPrefix: SANDBOX_SUBJECT_PREFIX }
      : { send: false, reason: "sandbox_sin_redireccion" };
  }
  const to = o.payerEmail.trim();
  return EMAIL_RE.test(to) ? { send: true, to, subjectPrefix: "" } : { send: false, reason: "sin_correo" };
}

/**
 * ¿Es un cobro de prueba? La marca `charges.sandbox` se escribe en un paso complementario que puede fallar:
 * por seguridad, además se considera de prueba al proveedor simulado y a Mercado Pago mientras MP_SANDBOX no sea «false».
 */
export function isSandboxCharge(o: { chargeSandbox: boolean; provider: string; mpSandbox: boolean }): boolean {
  return o.chargeSandbox || o.provider === "mock" || (o.provider === "mercadopago" && o.mpSandbox);
}
