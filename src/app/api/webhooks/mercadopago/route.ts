import { after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { mercadoPagoReader } from "@/lib/payments/mercadopago";
import { receiveWebhook } from "@/lib/payments/mp-events";
import { createSupabaseEventStore } from "@/lib/payments/mp-events-store";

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
    },
  );
  if (result.work) after(result.work);
  return Response.json(result.body, { status: result.status });
}
