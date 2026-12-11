// Registros sin datos personales (MP-07, B-27 e). Puro: se prueba con node --experimental-strip-types.
//
// Regla: un registro lleva un CÓDIGO de error y, como mucho, ids internos (uuid de suscripción, estado HTTP…).
// Nunca correos, teléfonos, tokens, ids del pagador ni cuerpos crudos de respuestas de Mercado Pago o Resend.
// `safeLog` aplica la regla por construcción: descarta campos con nombres sensibles y reemplaza cualquier valor
// que no tenga forma de código o id.

export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, string | number | boolean | null | undefined>;
export interface LogSink { info(m: string): void; warn(m: string): void; error(m: string): void }

const SAFE_VALUE = /^[A-Za-z0-9_.:-]{0,64}$/;
const FORBIDDEN_KEY = /(mail|correo|phone|tel[eé]fono|celular|token|payer|pagador|body|payload|name|nombre|card|tarjeta|secret|password|authorization|api.?key|^ip$)/i;

const cleanCode = (code: string) => code.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 80) || "sin_codigo";

/** Texto del registro: `[ambito] codigo clave=valor …`. Los campos sensibles se omiten y los valores raros se tapan. */
export function formatSafeLog(scope: string, code: string, fields: LogFields = {}): string {
  const parts = [`[${cleanCode(scope)}]`, cleanCode(code)];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null) continue;
    if (FORBIDDEN_KEY.test(k)) continue;
    const s = String(v);
    parts.push(`${cleanCode(k)}=${SAFE_VALUE.test(s) ? s : "[omitido]"}`);
  }
  return parts.join(" ");
}

export function safeLog(scope: string, code: string, fields: LogFields = {}, level: LogLevel = "warn", sink: LogSink = console): void {
  try { sink[level](formatSafeLog(scope, code, fields)); } catch { /* registrar nunca debe romper el flujo */ }
}
