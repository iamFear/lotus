import "server-only";
import { headers } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { LIMITS, RATE_LIMIT_MESSAGE, type RateRule } from "./limits";
import { safeLog } from "./log";
import {
  clientIpFrom, createMemoryStore, rateLimit, withFallback,
  type CheckKind, type RateCheck, type RateLimitResult, type RateStore,
} from "./rateLimit";

// Cableado del límite de intentos (MP-07, B-27 b): almacén en Postgres (compartido entre instancias serverless, sin
// infraestructura nueva) con respaldo en memoria por instancia. Función `lotus_rate_hit` en la migración de endurecimiento.
//
// Política ante fallos (falla ABIERTA con tope local):
//  * Sin llave de servicio (entorno local o demo) o con la base caída/la migración aún sin aplicar, se cuenta en memoria
//    de esta instancia: el límite sigue existiendo, solo deja de ser global. Nada se bloquea por un fallo del contador.
//  * No hay ningún sitio donde convenga fallar CERRADO: login, registro, checkout y autogestión ya dependen de la misma base,
//    así que si está caída fallan solos; y el aviso de Mercado Pago NO debe rechazarse por un contador (reintenta, pero
//    perder un cobro confirmado es peor que dejar pasar ráfagas por unos minutos).

const memory = createMemoryStore();

function databaseStore(): RateStore | null {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  return {
    async hit(key, limit, windowSeconds) {
      const { data, error } = await admin.rpc("lotus_rate_hit", { p_key: key, p_limit: limit, p_window_seconds: windowSeconds });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row || typeof row.allowed !== "boolean") throw new Error("rate_store");
      return { allowed: row.allowed, retryAfterSeconds: Number(row.retry_after_seconds) || 1 };
    },
  };
}

let warned = false;
function defaultStore(): RateStore {
  const db = databaseStore();
  if (!db) return memory;
  return withFallback(db, memory, () => {
    if (!warned) { warned = true; safeLog("rate-limit", "base_no_disponible_usando_memoria"); setTimeout(() => { warned = false; }, 60_000).unref?.(); }
  });
}

export type Subjects = Partial<Record<Exclude<CheckKind, "ip">, string | null | undefined>>;

/** IP del cliente de la petición actual (server actions y Server Components). */
export async function currentClientIp(): Promise<string> {
  const h = await headers();
  return clientIpFrom((n) => h.get(n));
}

/**
 * Cuenta un intento por IP y por cada sujeto (correo, link, token) con las reglas de `LIMITS[scope]`.
 * `ip` se pasa en las rutas API (no hay `headers()` de Next); en acciones y páginas se lee solo.
 */
export async function guardRate(
  scope: keyof typeof LIMITS,
  subjects: Subjects = {},
  opts: { ip?: string } = {},
): Promise<RateLimitResult> {
  const rules = LIMITS[scope] as Record<string, RateRule>;
  const ip = opts.ip ?? (await currentClientIp());
  const checks: RateCheck[] = [];
  if (rules.ip) checks.push({ kind: "ip", value: ip, ...rules.ip });
  for (const [kind, value] of Object.entries(subjects)) {
    const rule = rules[kind];
    if (rule && value) checks.push({ kind: kind as CheckKind, value, ...rule });
  }
  return rateLimit({ scope, checks }, { store: defaultStore(), pepper: process.env.LOTUS_RATE_LIMIT_PEPPER?.trim() || undefined });
}

export { RATE_LIMIT_MESSAGE };
