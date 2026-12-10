// Validación de la firma de los avisos (webhooks) de Mercado Pago (B-22). Puro: solo node:crypto.
//
// La cabecera `x-signature` trae `ts=<epoch>,v1=<hex>`. El HMAC-SHA256 se calcula con la clave secreta del
// webhook sobre el manifiesto `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`. `data.id` sale de la URL
// (`?data.id=`) y va en minúscula si es alfanumérico; una pieza ausente se omite del manifiesto.
// La comparación es en tiempo constante y se rechazan firmas fuera de una ventana de tiempo.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Antigüedad máxima (y adelanto máximo de reloj) de un aviso firmado. */
export const SIGNATURE_WINDOW_MS = 10 * 60 * 1000;

export type SignatureResult =
  | { ok: true }
  | { ok: false; reason: "sin_secreto" | "sin_firma" | "firma_mal_formada" | "fuera_de_ventana" | "firma_invalida" };

export interface SignatureInput {
  secret: string | undefined;
  /** Valor de la cabecera `x-signature`. */
  signature: string | null | undefined;
  /** Valor de la cabecera `x-request-id`. */
  requestId: string | null | undefined;
  /** `data.id` de la URL (o del cuerpo si la URL no lo trae). */
  dataId: string | null | undefined;
  now?: Date;
  windowMs?: number;
}

/** `data.id` normalizado para el manifiesto: minúscula si es alfanumérico. */
export function normalizeDataId(id: string): string {
  return /^[A-Za-z0-9]+$/.test(id) ? id.toLowerCase() : id;
}

export function buildManifest(p: { dataId?: string | null; requestId?: string | null; ts: string }): string {
  let m = "";
  if (p.dataId) m += `id:${normalizeDataId(p.dataId)};`;
  if (p.requestId) m += `request-id:${p.requestId};`;
  m += `ts:${p.ts};`;
  return m;
}

export function computeSignature(secret: string, manifest: string): string {
  return createHmac("sha256", secret).update(manifest).digest("hex");
}

function parseHeader(h: string): { ts: string; v1: string } | null {
  let ts: string | undefined;
  let v1: string | undefined;
  for (const part of h.split(",")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === "ts") ts = v;
    else if (k === "v1") v1 = v;
  }
  if (!ts || !v1 || !/^\d{9,16}$/.test(ts) || !/^[0-9a-fA-F]{64}$/.test(v1)) return null;
  return { ts, v1: v1.toLowerCase() };
}

export function verifyMercadoPagoSignature(input: SignatureInput): SignatureResult {
  if (!input.secret) return { ok: false, reason: "sin_secreto" };
  if (!input.signature) return { ok: false, reason: "sin_firma" };
  const parsed = parseHeader(input.signature);
  if (!parsed) return { ok: false, reason: "firma_mal_formada" };

  // `ts` en milisegundos (13 dígitos) o segundos (10): se normaliza a milisegundos.
  const tsMs = parsed.ts.length <= 11 ? Number(parsed.ts) * 1000 : Number(parsed.ts);
  const now = (input.now ?? new Date()).getTime();
  if (!Number.isFinite(tsMs) || Math.abs(now - tsMs) > (input.windowMs ?? SIGNATURE_WINDOW_MS)) {
    return { ok: false, reason: "fuera_de_ventana" };
  }

  const expected = Buffer.from(computeSignature(input.secret, buildManifest({ dataId: input.dataId, requestId: input.requestId, ts: parsed.ts })), "hex");
  const given = Buffer.from(parsed.v1, "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "firma_invalida" };
  return { ok: true };
}
