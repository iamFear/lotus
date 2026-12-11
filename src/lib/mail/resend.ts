// Cliente mínimo de Resend por `fetch` (sin paquete). Solo envía un correo; no reintenta por su cuenta:
// quien lo llama decide según `retryable`. Reglas de seguridad:
//  * La llave solo viaja en la cabecera Authorization; nunca aparece en mensajes, errores ni registros.
//  * Los motivos de error son códigos cortos (p. ej. `resend_http_403:validation_error`), nunca el texto
//    de la respuesta, que puede repetir el correo del destinatario.
// Puro salvo por el `fetch` inyectable: se prueba con node --experimental-strip-types sin red.

export const RESEND_URL = "https://api.resend.com/emails";

export interface EmailMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  /** Resend ignora un segundo envío con la misma clave durante 24 h. */
  idempotencyKey: string;
}

export type SendResult = { ok: true } | { ok: false; retryable: boolean; reason: string };

export interface ResendOptions {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** «ana.perez@correo.co» → «a***@correo.co»: para registros, nunca el correo completo. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

async function errorName(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json();
    const name = body && typeof body === "object" ? (body as { name?: unknown }).name : null;
    return typeof name === "string" && /^[a-z_]{1,64}$/.test(name) ? name : null;
  } catch {
    return null;
  }
}

export async function sendEmail(msg: EmailMessage, opts: ResendOptions): Promise<SendResult> {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  let res: Response;
  try {
    res = await doFetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": msg.idempotencyKey,
      },
      body: JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch (e) {
    // Red caída o tiempo agotado: reintentable. No se copia el mensaje del error (podría traer la URL o cabeceras).
    return { ok: false, retryable: true, reason: e instanceof Error && e.name === "TimeoutError" ? "resend_timeout" : "resend_inaccesible" };
  }
  if (res.ok) return { ok: true };

  const name = await errorName(res);
  const reason = `resend_http_${res.status}${name ? `:${name}` : ""}`;
  // 429 (límite) y 5xx: se reintenta. 409 solo si es la carrera de la misma clave de idempotencia.
  const retryable = res.status >= 500 || res.status === 429 || (res.status === 409 && name === "concurrent_idempotent_requests");
  return { ok: false, retryable, reason };
}
