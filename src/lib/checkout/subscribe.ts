import "server-only";
import { after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments";
import { chargeBreakdown, getPlan } from "@/lib/payments/billing";
import { countLiveSubscribers, loadMerchantPlan } from "@/lib/plan/server";
import { decideNewSubscriber, SUBSCRIBER_LIMIT_MESSAGE } from "@/lib/plan/limits";
import { hashManageToken, newManageToken } from "@/lib/payments/tokens";
import { payoutAccountRequired } from "@/lib/payouts/admin";
import { isFrequency, nextChargeAfter } from "@/lib/links/model";
import { sendConfirmationSafe } from "@/lib/mail/send-confirmation";
import { publicOrigin } from "@/lib/links/server";
import {
  buildExternalReference, gatewayKeyFor, isUuid, isWellFormedCardToken, manageTokenFor, subscriptionIdFor,
} from "./attempt";
import type { CheckoutInput } from "./payer";

export type SubscribeResult =
  | {
      ok: true;
      token: string;
      /** true = la suscripción quedó autorizada pero el primer pago aún se está confirmando. */
      pending?: boolean;
    }
  | {
      ok: false;
      error: string;
      /**
       * Qué hacer con la clave de intento del navegador: «new» tras un rechazo (el pagador usará otra
       * tarjeta: es otro intento); «same» ante un fallo técnico (si MP ya había creado la suscripción,
       * el reintento con la misma clave la encuentra en vez de duplicarla).
       */
      retry?: "new" | "same";
    };

export const CHECKOUT_UNAVAILABLE =
  "Los cobros de prueba todavía no están habilitados en este entorno. Avísale a quien te envió el link.";

const GENERIC = "No pudimos procesar tu suscripción. Inténtalo de nuevo en un momento.";

/**
 * Alta de un pagador en un link (B-10, B-19). Orden: (1) leer el link y SUS condiciones de la base
 * (B-20: monto, frecuencia y cuotas nunca vienen del navegador), (2) fijar el id de la suscripción
 * ANTES de llamar a la pasarela para armar la `external_reference`, (3) pedirle la suscripción y la
 * primera cuota, (4) registrar todo en una transacción de base de datos con las cifras reales de la
 * pasarela si llegaron (si no, la estimación y retención 0). Si la pasarela no confirmó el primer pago,
 * la suscripción queda «pendiente» sin cobro aprobado.
 */
export async function subscribeToLink(slug: string, input: CheckoutInput): Promise<SubscribeResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: CHECKOUT_UNAVAILABLE };

  const { data: link, error: linkErr } = await admin
    .from("payment_links")
    .select("id, user_id, title, status, amount_cop, frequency, installments")
    .eq("slug", slug)
    .maybeSingle();
  if (linkErr) return { ok: false, error: GENERIC, retry: "same" };
  if (!link || link.status === "archivado" || !isFrequency(link.frequency))
    return { ok: false, error: "Este link ya no está disponible.", retry: "same" };
  if (link.status !== "activo") return { ok: false, error: "Este link no está recibiendo nuevas suscripciones por ahora.", retry: "same" };

  const amountCop = Number(link.amount_cop);
  const provider = getPaymentProvider();

  // B-16: con una pasarela real el comercio debe tener dónde recibir su dinero.
  if (payoutAccountRequired(provider.id)) {
    const { data: acct, error } = await admin.from("merchant_payout_accounts").select("user_id").eq("user_id", link.user_id).maybeSingle();
    if (error) return { ok: false, error: GENERIC, retry: "same" };
    if (!acct) return { ok: false, error: "Este link todavía no puede recibir pagos. Avísale a quien te lo envió.", retry: "same" };
  }

  // La pasarela que lleva el calendario exige token de tarjeta e intento; el mock sigue como antes.
  const gatewayFlow = provider.managesSchedule;
  let subscriptionId: string | undefined;
  let manage: { token: string; hash: string };
  if (gatewayFlow) {
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret || !isWellFormedCardToken(input.cardToken) || !isUuid(input.attemptKey)) return { ok: false, error: GENERIC, retry: "new" };
    subscriptionId = subscriptionIdFor(input.attemptKey, link.id);
    const token = manageTokenFor(secret, subscriptionId);
    manage = { token, hash: hashManageToken(token) };

    // Repetición del mismo envío (doble clic, reintento de red): la suscripción ya existe; no se llama a la pasarela.
    const { data: existing } = await admin.from("subscriptions").select("status").eq("id", subscriptionId).maybeSingle();
    if (existing) return { ok: true, token, pending: existing.status === "pendiente" };
  } else {
    manage = newManageToken();
  }

  // Mismo correo ya suscrito (B-12): se avisa ANTES de llamar a la pasarela para no cobrar algo que la base rechazaría.
  const emailPattern = input.payer.email.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: dup, error: dupErr } = await admin.from("subscriptions").select("id")
    .eq("link_id", link.id).ilike("payer_email", emailPattern).in("status", ["pendiente", "activa"]).limit(1);
  if (dupErr) return { ok: false, error: GENERIC, retry: "same" };
  if (dup && dup.length > 0) return { ok: false, error: "Ya tienes una suscripción activa a este link con ese correo.", retry: "new" };

  // B-23: límite de suscriptores del plan del comercio. Va ANTES de llamar a la pasarela para no cobrar algo que
  // luego se rechazaría. Solo frena altas nuevas: las repeticiones del mismo envío ya volvieron arriba, y los
  // cobros de suscripciones existentes (webhook, conciliación, cuotas programadas) nunca pasan por aquí.
  // Al pagador solo se le dice que el link no recibe altas por ahora: no se revela el plan ni el límite.
  // Riesgo residual: dos altas simultáneas pueden leer el mismo conteo y pasarse del tope por 1-2 (ver docs).
  const plan = await loadMerchantPlan(admin, link.user_id);
  if (getPlan(plan.planId).maxActiveSubscribers !== null) {
    const live = await countLiveSubscribers(admin, link.user_id);
    if (live === null) return { ok: false, error: GENERIC, retry: "same" };
    if (!decideNewSubscriber(plan.planId, live).allowed) return { ok: false, error: SUBSCRIBER_LIMIT_MESSAGE, retry: "same" };
  }

  let started;
  try {
    started = await provider.startSubscription({
      idempotencyKey: subscriptionId ? gatewayKeyFor(subscriptionId) : crypto.randomUUID(),
      amountCop,
      frequency: link.frequency,
      installments: link.installments,
      payer: input.payer,
      simulate: provider.supportsSimulation ? input.simulate : undefined,
      cardToken: gatewayFlow ? input.cardToken : undefined,
      externalReference: subscriptionId ? buildExternalReference(link.user_id, link.id, subscriptionId) : undefined,
      reason: link.title,
      startDate: new Date(),
    });
  } catch {
    return { ok: false, error: "No pudimos comunicarnos con el proveedor de pagos. No se hizo ningún cobro; inténtalo de nuevo.", retry: "same" };
  }
  if (started.status === "rejected") return { ok: false, error: started.reason, retry: "new" };

  const now = new Date();
  const first = started.status === "approved" ? started : null; // null = pendiente: sin primer cobro aprobado
  const terms = { frequency: link.frequency, installments: link.installments };

  // Cifras reales de la pasarela si son coherentes; si no, la estimación y retención 0.
  // Comisión de Lotus del plan REAL del comercio (`plan` de arriba puede ser el simulado por un administrador).
  const breakdown = chargeBreakdown(amountCop);
  const lotusFeeCop = breakdown.lotusFeeCop;
  const estimate = breakdown.totalFeeCop; // MP estimada + Lotus
  let feeCop = estimate;
  let withholdingCop = 0;
  if (first && first.feeCop !== undefined && first.withholdingCop !== undefined) {
    const real = first.feeCop + lotusFeeCop;
    if (Number.isSafeInteger(real) && real >= 0 && first.withholdingCop >= 0 && real + first.withholdingCop < amountCop) {
      feeCop = real;
      withholdingCop = first.withholdingCop;
    }
  }

  const { data: newSubscriptionId, error } = await admin.rpc("lotus_start_subscription", {
    p_link_id: link.id,
    p_payer_name: input.payer.name,
    p_payer_email: input.payer.email,
    p_payer_phone: input.payer.phone,
    p_provider: provider.id,
    p_provider_ref: started.providerRef,
    p_manage_token_hash: manage.hash,
    p_terms_accepted_at: now.toISOString(),
    p_fee_cop: first ? feeCop : 0,
    p_next_charge_at: nextChargeAfter(now, terms, 1)?.toISOString() ?? null,
    p_charge_ref: first ? first.chargeRef : null,
    p_subscription_id: subscriptionId ?? null,
    p_withholding_cop: first ? withholdingCop : 0,
    p_pending: !first,
  });

  if (error) {
    // Otro envío del mismo intento ganó la carrera: la suscripción ya existe.
    if (subscriptionId && error.code === "23505" && error.message.includes("subscriptions_pkey")) {
      return { ok: true, token: manage.token, pending: !first };
    }
    if (error.code === "23505") {
      if (gatewayFlow) await provider.cancelSubscription(started.providerRef).catch(() => {});
      return { ok: false, error: "Ya tienes una suscripción activa a este link con ese correo.", retry: "new" };
    }
    if (error.message.includes("link_unavailable")) {
      if (gatewayFlow) await provider.cancelSubscription(started.providerRef).catch(() => {});
      return { ok: false, error: "Este link ya no está disponible.", retry: "same" };
    }
    if (!gatewayFlow) {
      await provider.cancelSubscription(started.providerRef).catch(() => {});
      return { ok: false, error: "No pudimos registrar tu suscripción. Inténtalo de nuevo en un momento.", retry: "same" };
    }
    // Con la pasarela real NO se cancela: puede que ya haya cobrado. La referencia externa permite conciliarla (MP-04).
    return {
      ok: false, retry: "same",
      error: "Recibimos tu solicitud pero no pudimos terminar de registrarla. Si ves un cobro de tu tarjeta, no vuelvas a pagar: lo confirmaremos en unos minutos.",
    };
  }
  if (first) {
    // MP-05: neto que informó la pasarela, fecha de disponibilidad y marca de prueba. Es complementario: si
    // falla (o la migración aún no está), el cobro ya quedó bien registrado y el aviso de Mercado Pago lo repite.
    await admin.rpc("lotus_set_charge_details", {
      p_provider: provider.id,
      p_provider_ref: first.chargeRef,
      p_mp_net_cop: first.mpNetCop ?? null,
      p_money_release_at: first.releaseAt ?? null,
      p_sandbox: provider.sandbox,
    }).then(() => undefined, () => undefined);
    // La comisión de Lotus (ya incluida en fee_cop) se guarda aparte para mostrarla como línea propia. Con 0 no se llama.
    if (lotusFeeCop > 0) {
      await admin.rpc("lotus_set_charge_lotus_fee", {
        p_provider: provider.id, p_provider_ref: first.chargeRef, p_lotus_fee_cop: lotusFeeCop,
      }).then(() => undefined, () => undefined);
    }

    // B-26: correo de confirmación de la primera cuota, DESPUÉS de responder (after) y sin poder afectar el resultado.
    // Un reintento, otro aviso o la conciliación no envían un segundo correo: el reclamo atómico vive en la base.
    const confirmationId = subscriptionId ?? (typeof newSubscriptionId === "string" ? newSubscriptionId : null);
    if (confirmationId) {
      const requestOrigin = await publicOrigin().catch(() => null);
      const send = () => sendConfirmationSafe(confirmationId, { requestOrigin, manageToken: manage.token });
      try { after(send); } catch { void send(); }
    }
  }
  return { ok: true, token: manage.token, pending: !first };
}
