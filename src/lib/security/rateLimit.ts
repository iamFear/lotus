// Límite de intentos (MP-07, B-27 b). Puro: el almacén se inyecta, así se prueba con node --experimental-strip-types
// sin base de datos. La implementación real (Postgres, compartida entre instancias serverless) está en guard.ts.
//
// Privacidad: la IP, el correo, el token o el slug NUNCA se guardan en claro. La llave es
// sha256(pepper | ámbito | tipo | valor). El pepper sale de LOTUS_RATE_LIMIT_PEPPER (secreto de servidor); sin él se usa un
// valor fijo de desarrollo (el hash sigue ocultando el dato, pero con pepper propio no se puede precalcular).
import { createHash } from "node:crypto";
import type { RateRule } from "./limits.ts";
import { safeLog } from "./log.ts";

export interface HitResult { allowed: boolean; retryAfterSeconds: number }
export interface RateStore {
  /** Cuenta un intento en la ventana fija vigente de `key` y dice si cabe dentro de `limit`. */
  hit(key: string, limit: number, windowSeconds: number): Promise<HitResult>;
}

export const DEV_PEPPER = "lotus-dev-pepper-no-secreto";

export type CheckKind = "ip" | "email" | "link" | "token";
export interface RateCheck extends RateRule { kind: CheckKind; value: string }

export interface RateLimitResult {
  allowed: boolean;
  /** Segundos que debe esperar quien fue bloqueado (para `Retry-After`). 0 si pasó. */
  retryAfter: number;
  /** true = el almacén falló y se dejó pasar (política: falla abierta, con aviso en el registro). */
  degraded: boolean;
}

export interface RateLimitDeps {
  store: RateStore;
  pepper?: string;
  log?: (code: string) => void;
}

export function hashRateKey(pepper: string, scope: string, kind: string, value: string): string {
  return createHash("sha256").update(`${pepper}|${scope}|${kind}|${value}`).digest("hex");
}

/**
 * Evalúa las comprobaciones EN ORDEN y se detiene en la primera que se excede: así quien ya está bloqueado por IP no
 * gasta además el contador del correo/link de otra persona. Pon primero la IP.
 *
 * Política ante fallo del almacén (decisión de MP-07): falla ABIERTA. Si la base no responde no se tumba el login, el
 * registro, el checkout ni el aviso de Mercado Pago por un contador; el fallo queda en el registro (solo un código). El
 * cableado real (guard.ts) añade un respaldo en memoria por instancia, así que «abierta» sigue siendo «con un tope local».
 */
export async function rateLimit(
  input: { scope: string; checks: RateCheck[] },
  deps: RateLimitDeps,
): Promise<RateLimitResult> {
  const pepper = deps.pepper || DEV_PEPPER;
  const log = deps.log ?? ((code: string) => safeLog("rate-limit", code));
  for (const c of input.checks) {
    if (!c.value) continue; // sin dato (p. ej. sin IP) no hay a quién contar
    try {
      const r = await deps.store.hit(hashRateKey(pepper, input.scope, c.kind, c.value), c.limit, c.windowSeconds);
      if (!r.allowed) return { allowed: false, retryAfter: Math.max(1, Math.ceil(r.retryAfterSeconds)), degraded: false };
    } catch {
      log(`almacen_no_disponible:${input.scope}`);
      return { allowed: true, retryAfter: 0, degraded: true };
    }
  }
  return { allowed: true, retryAfter: 0, degraded: false };
}

// ---------- IP del cliente ----------

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6 = /^[0-9a-f:.]{2,45}$/i;

/** IPv4 tal cual; IPv6 reducida a su /64 (quien tiene un /64 puede rotar los otros 64 bits a voluntad). */
function normalizeIp(raw: string): string | null {
  const ip = raw.trim().toLowerCase();
  if (IPV4.test(ip)) return ip.split(".").every((n) => Number(n) <= 255) ? ip : null;
  if (!IPV6.test(ip) || !ip.includes(":")) return null;
  const head = ip.split("::")[0];
  const groups = head.split(":").filter(Boolean);
  return ip.includes("::") && groups.length < 4 ? `${groups.join(":")}::` : groups.slice(0, 4).join(":");
}

/**
 * IP del cliente desde las cabeceras que pone Vercel. Fuera de Vercel esas cabeceras las controla el cliente, así que
 * la IP solo sirve como LLAVE de límite (nunca para autorizar nada): falsearla permite esquivar el tope por IP, pero no
 * el del correo, token o link. Sin IP válida devuelve «desconocida»: todo ese tráfico comparte un solo cubo.
 */
export function clientIpFrom(get: (name: string) => string | null): string {
  const first = (v: string | null) => (v ? v.split(",")[0] : null);
  const candidates = [get("x-vercel-forwarded-for"), get("x-real-ip"), first(get("x-forwarded-for"))];
  for (const c of candidates) {
    const ip = c ? normalizeIp(first(c) ?? "") : null;
    if (ip) return ip;
  }
  return "desconocida";
}

// ---------- Almacén en memoria (pruebas y respaldo por instancia) ----------

export function createMemoryStore(now: () => number = Date.now, maxKeys = 5000): RateStore & { size(): number } {
  const m = new Map<string, { count: number; end: number }>();
  return {
    size: () => m.size,
    async hit(key, limit, windowSeconds) {
      const t = now();
      const w = windowSeconds * 1000;
      const start = Math.floor(t / w) * w;
      const k = `${key}:${start}`;
      if (m.size >= maxKeys) for (const [kk, v] of m) if (v.end <= t) m.delete(kk);
      if (m.size >= maxKeys) m.clear(); // tope duro de memoria
      const e = m.get(k) ?? { count: 0, end: start + w };
      e.count++;
      m.set(k, e);
      return { allowed: e.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((e.end - t) / 1000)) };
    },
  };
}

/** Intenta primero `primary`; si lanza, cuenta en `fallback` (así un fallo de la base no deja sin tope). */
export function withFallback(primary: RateStore, fallback: RateStore, onFallback?: () => void): RateStore {
  return {
    async hit(key, limit, windowSeconds) {
      try { return await primary.hit(key, limit, windowSeconds); } catch { onFallback?.(); return fallback.hit(key, limit, windowSeconds); }
    },
  };
}
