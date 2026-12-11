import { after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { mercadoPagoReader } from "@/lib/payments/mercadopago";
import { receiveWebhook } from "@/lib/payments/mp-events";
import { createSupabaseEventStore } from "@/lib/payments/mp-events-store";
import { sendConfirmationSafe } from "@/lib/mail/send-confirmation";
import { clientIpFrom } from "@/lib/security/rateLimit";
import { guardRate } from "@/lib/security/guard";

// Avisos de Mercado Pago (MP-04, B-22). Firma inválida o secreto ausente → 401 sin tocar la base.
// Responde 200 enseguida y procesa con after(): en Vercel, lo que corre después de responder sin
// after() se corta. El aviso solo dispara una consulta a Mercado Pago; nunca se cree su contenido.
export const maxDuration = 60;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const result = await receiveWebhook(
    { rawBody, searchParams: new URL(request.url).searchParams, header: (n) => request.headers.get(n) },
    {
      secret: process.env.MP_WEBHOOK_SECRET?.trim() || undefined,
      store: createSupabaseEventStore(getSupabaseAdmin),
      reader: mercadoPagoReader,
      // B-27 (b): por IP, con tope alto y solo con la firma ya verificada (ver receiveWebhook).
      limiter: () => guardRate("webhook", {}, { ip: clientIpFrom((n) => request.headers.get(n)) }),
      // B-26: correo de confirmación de la primera cuota. Corre dentro de after(), nunca antes de responder.
      onFirstCharge: (subscriptionId) => sendConfirmationSafe(subscriptionId, { requestOrigin: new URL(request.url).origin }),
    },
  );
  if (result.work) after(result.work);
  return Response.json(result.body, {
    status: result.status,
    headers: result.retryAfter ? { "Retry-After": String(result.retryAfter) } : undefined,
  });
}
