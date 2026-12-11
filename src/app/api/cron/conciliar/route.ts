import { timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { mercadoPagoReader } from "@/lib/payments/mercadopago";
import { reconcile } from "@/lib/payments/mp-events";
import { createSupabaseEventStore } from "@/lib/payments/mp-events-store";
import { sendConfirmationSafe, sweepPendingConfirmations } from "@/lib/mail/send-confirmation";

// Red de seguridad horaria (MP-04, B-24): reintenta avisos con error y recupera cobros aprobados cuyo
// aviso nunca llegó. Vercel envía `Authorization: Bearer <CRON_SECRET>`; sin secreto o con otro → 401.
export const maxDuration = 60;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) return new Response("No autorizado", { status: 401 });
  const admin = getSupabaseAdmin();
  if (!admin) return Response.json({ ok: false, motivo: "sin_base_de_datos" }, { status: 503 });
  try {
    const requestOrigin = new URL(request.url).origin;
    const summary = await reconcile({
      store: createSupabaseEventStore(getSupabaseAdmin), reader: mercadoPagoReader,
      onFirstCharge: (subscriptionId) => sendConfirmationSafe(subscriptionId, { requestOrigin }),
    });
    // B-26: reintenta correos de confirmación pendientes (máx. 20 por corrida; nunca lanza).
    const correos = await sweepPendingConfirmations({ limit: 20, requestOrigin });
    // B-27 (b): limpieza de los contadores de intentos vencidos. Best-effort: si falla (p. ej. migración sin aplicar) no afecta nada.
    await admin.rpc("lotus_rate_purge").then(() => undefined, () => undefined);
    return Response.json({ ok: true, ...summary, correosRevisados: correos });
  } catch {
    return Response.json({ ok: false, motivo: "error_interno" }, { status: 500 });
  }
}
