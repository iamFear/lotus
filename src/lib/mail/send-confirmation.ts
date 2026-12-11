import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { manageTokenFor } from "@/lib/checkout/attempt";
import { hashManageToken } from "@/lib/payments/tokens";
import { mpSandboxFromEnv } from "@/lib/payments/mercadopago";
import { runConfirmation, type ConfirmationPorts, type ConfirmationStore } from "./confirmation-flow";
import { isSandboxCharge, readMailConfig } from "./destination";
import { sendEmail } from "./resend";

// Correo de confirmación de la primera cuota (B-26): conexión con Supabase (service role) y Resend.
// Toda la lógica está en confirmation-flow.ts; aquí solo se conectan los puertos.

/**
 * Origen público para el enlace /s/<token>. Sale de NEXT_PUBLIC_SITE_URL (configuración de confianza). Solo fuera de
 * producción se acepta el origen de la petición como respaldo: en producción un encabezado Host manipulado no puede
 * fabricar un enlace de gestión (que lleva un token secreto) hacia otro dominio.
 */
export function resolveOrigin(requestOrigin?: string | null): string | null {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const candidate = fromEnv || (process.env.NODE_ENV !== "production" ? requestOrigin?.trim().replace(/\/+$/, "") : "");
  return candidate && /^https?:\/\/[^\s/]+$/.test(candidate) ? candidate : null;
}

export function createSupabaseConfirmationStore(admin: SupabaseClient): ConfirmationStore {
  return {
    async peek(id) {
      const { data: sub, error } = await admin.from("subscriptions").select("provider, payer_email, manage_token_hash").eq("id", id).maybeSingle();
      if (error) throw new Error("peek");
      if (!sub) return null;
      const { data: ch, error: e2 } = await admin.from("charges").select("sandbox")
        .eq("subscription_id", id).eq("status", "aprobada").order("installment_no").order("attempt").limit(1).maybeSingle();
      if (e2) throw new Error("peek:charge");
      if (!ch) return null;
      return {
        provider: String(sub.provider), sandbox: Boolean(ch.sandbox),
        payerEmail: String(sub.payer_email), manageTokenHash: String(sub.manage_token_hash),
      };
    },
    async claim(id) {
      const { data, error } = await admin.rpc("lotus_claim_confirmation_email", { p_subscription: id });
      if (error) throw new Error("claim");
      const r = Array.isArray(data) ? data[0] : data;
      if (!r) return null;
      return {
        payerName: String(r.out_payer_name), payerEmail: String(r.out_payer_email), amountCop: Number(r.out_amount_cop),
        frequency: String(r.out_frequency), installments: r.out_installments === null ? null : Number(r.out_installments),
        nextChargeAt: r.out_next_charge_at ?? null, linkTitle: String(r.out_link_title), merchantName: String(r.out_merchant_name ?? "tu comercio"),
        paidAt: String(r.out_paid_at), sandbox: Boolean(r.out_sandbox), provider: String(r.out_provider),
      };
    },
    async finish(id, ok, countAttempt) {
      const { error } = await admin.rpc("lotus_finish_confirmation_email", { p_subscription: id, p_ok: ok, p_count_attempt: countAttempt });
      if (error) throw new Error("finish");
    },
  };
}

interface SendOptions {
  /** Origen de la petición (solo respaldo fuera de producción). */
  requestOrigin?: string | null;
  /** Token de gestión ya conocido (el proveedor simulado lo genera al azar y no se puede derivar). */
  manageToken?: string;
}

/**
 * Envía (una sola vez) el correo de confirmación de la suscripción. NUNCA lanza: un fallo del correo no cambia el
 * resultado del cobro; si quedó pendiente, la conciliación horaria lo reintenta.
 */
export async function sendConfirmationSafe(subscriptionId: string, opts: SendOptions = {}): Promise<void> {
  try {
    const config = readMailConfig(process.env);
    if (!config) return; // correo apagado: ni siquiera se consulta la base
    const admin = getSupabaseAdmin();
    const origin = resolveOrigin(opts.requestOrigin);
    if (!admin || !origin) return;
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const ports: ConfirmationPorts = {
      config,
      store: createSupabaseConfirmationStore(admin),
      send: (msg) => sendEmail(msg, { apiKey: config.apiKey }),
      isSandbox: ({ chargeSandbox, provider }) => isSandboxCharge({ chargeSandbox, provider, mpSandbox: mpSandboxFromEnv() }),
      manageUrl: (id, peek) => {
        // Mercado Pago: el token se deriva del secreto del servidor; el simulado, solo si el llamador lo trae.
        const token = opts.manageToken ?? (peek.provider === "mercadopago" && secret ? manageTokenFor(secret, id) : null);
        // Si el secreto cambió, el enlace derivado ya no abriría la suscripción: mejor no enviarlo.
        if (!token || hashManageToken(token) !== peek.manageTokenHash) return null;
        return `${origin}/s/${token}`;
      },
    };
    await runConfirmation(subscriptionId, ports);
  } catch {
    /* nunca se propaga */
  }
}

/** Conciliación horaria: reintenta los correos pendientes (máx. `limit` por corrida). Devuelve cuántos se intentaron. */
export async function sweepPendingConfirmations(opts: { limit?: number; requestOrigin?: string | null } = {}): Promise<number> {
  try {
    if (!readMailConfig(process.env)) return 0;
    const admin = getSupabaseAdmin();
    if (!admin) return 0;
    const { data, error } = await admin.from("subscriptions").select("id")
      .is("confirmation_sent_at", null).lt("confirmation_attempts", 5).neq("status", "cancelada").gt("charges_paid", 0)
      // El simulado no deja derivar el enlace de gestión; y un correo de «bienvenida» de hace más de una semana ya no tiene sentido.
      .neq("provider", "mock").gte("created_at", new Date(Date.now() - 7 * 24 * 3_600_000).toISOString())
      .order("created_at", { ascending: false }).limit(opts.limit ?? 20);
    if (error || !data) return 0;
    for (const row of data) await sendConfirmationSafe(String(row.id), { requestOrigin: opts.requestOrigin });
    return data.length;
  } catch {
    return 0;
  }
}
