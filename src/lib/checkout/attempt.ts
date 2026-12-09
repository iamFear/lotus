// Idempotencia del alta con Mercado Pago (B-19). El navegador genera una clave de intento (uuid) por
// cada intento de pago; de ella salen, de forma determinista, el id de la suscripción, la clave de
// idempotencia enviada a la pasarela y el token de gestión. Repetir el envío (doble clic, reintento
// de red) reproduce los mismos valores: no se crea una segunda suscripción ni un segundo cobro.
// Puro (solo node:crypto): se prueba con node --experimental-strip-types.
import { createHash, createHmac } from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** Token de tarjeta de un solo uso de Mercado Pago: alfanumérico; se acota para no aceptar basura. */
export const isWellFormedCardToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(v);

/** uuid (formato v4) derivado de la clave de intento y del link: mismo intento → misma suscripción. */
export function subscriptionIdFor(attemptKey: string, linkId: string): string {
  const h = createHash("sha256").update(`lotus-sub:${linkId}:${attemptKey.toLowerCase()}`).digest();
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** Clave `X-Idempotency-Key` para la pasarela (distinta del id de la suscripción). */
export function gatewayKeyFor(subscriptionId: string): string {
  return `lotus-sub-${subscriptionId}`;
}

/**
 * Token de gestión (/s/<token>) derivado con HMAC-SHA256 de un secreto del servidor: 256 bits que no
 * se pueden adivinar, y que permiten devolver el mismo enlace si el envío se repite. En la base solo
 * vive su hash SHA-256, como siempre.
 */
export function manageTokenFor(secret: string, subscriptionId: string): string {
  return createHmac("sha256", secret).update(`lotus-manage:${subscriptionId}`).digest("base64url");
}

/** `lotus:<comercio>:<link>:<suscripción>`: la pasarela la copia a cada pago (conciliación, MP-04). */
export function buildExternalReference(merchantId: string, linkId: string, subscriptionId: string): string {
  return `lotus:${merchantId}:${linkId}:${subscriptionId}`;
}

export function parseExternalReference(ref: string): { merchantId: string; linkId: string; subscriptionId: string } | null {
  const parts = ref.split(":");
  if (parts.length !== 4 || parts[0] !== "lotus" || !parts.slice(1).every(isUuid)) return null;
  return { merchantId: parts[1], linkId: parts[2], subscriptionId: parts[3] };
}
