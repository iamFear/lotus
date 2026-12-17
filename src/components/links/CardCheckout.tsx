"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { CalendarX, CircleAlert, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { subscribeWithCardAction, type CardCheckoutResult } from "@/app/p/[slug]/actions";
import { AuthField } from "@/components/AuthField";
import { CheckoutLegalNote } from "@/components/legal/CheckoutLegalNote";
import { normalizeEmail } from "@/lib/auth/validation";
import type { PayerFieldErrors } from "@/lib/checkout/payer";
import { cop } from "@/lib/format";

// Checkout con tarjeta (B-18). El formulario seguro de Mercado Pago (Card Payment Brick) vive en un
// iframe de la pasarela: Lotus solo recibe un token de un solo uso. Nunca ve el número ni el CVV, y
// al servidor viajan únicamente ese token, los datos del pagador y la clave del intento.

const SDK_URL = "https://sdk.mercadopago.com/js/v2";
const CONTAINER_ID = "lotus-card-brick";

interface BrickController { unmount(): void }
interface MercadoPagoInstance {
  bricks(): { create(name: "cardPayment", containerId: string, settings: unknown): Promise<BrickController> };
}
declare global {
  interface Window { MercadoPago?: new (publicKey: string, options?: { locale?: string; deviceProfileCspNonce?: string }) => MercadoPagoInstance }
}

type Phase = "loading" | "ready" | "processing" | "confirming";

export function CardCheckout({ slug, amountCop, merchantName, publicKey, sandbox }: { slug: string; amountCop: number; merchantName: string; publicKey: string; sandbox: boolean }) {
  const router = useRouter();
  const [sdkReady, setSdkReady] = useState(() => typeof window !== "undefined" && !!window.MercadoPago);
  const [brickReady, setBrickReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<PayerFieldErrors>({});
  const [values, setValues] = useState({ name: "", email: "", phone: "", website: "" });
  const [terms, setTerms] = useState(false);
  // Correo válido ya fijado en el Brick (al tenerlo, el Brick oculta su propio campo de correo).
  const [brickEmail, setBrickEmail] = useState<string | null>(null);

  // El callback del Brick se crea una vez: lee siempre los últimos valores desde refs.
  const latest = useRef({ values, terms });
  useEffect(() => { latest.current = { values, terms }; }, [values, terms]);
  const attempt = useRef<string>("");
  useEffect(() => { attempt.current = crypto.randomUUID(); }, []);
  const alertRef = useRef<HTMLDivElement>(null);

  const fail = useCallback((message: string, fe?: PayerFieldErrors) => {
    setError(message);
    setFieldErrors(fe ?? {});
    setPhase("ready");
    // Foco al error (o al primer campo inválido) para quien usa lector de pantalla o teclado.
    requestAnimationFrame(() => {
      const first = fe && (["name", "email", "phone", "terms"] as const).find((k) => fe[k]);
      const target = first ? document.getElementById(first === "terms" ? "card-terms" : first) : alertRef.current;
      target?.focus();
    });
  }, []);

  useEffect(() => {
    if (!sdkReady || !window.MercadoPago) return;
    let cancelled = false;
    let controller: BrickController | undefined;
    // La huella antifraude del SDK inyecta un script en línea: necesita el nonce de la CSP de este documento (B-27 a).
    const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
    const mp = new window.MercadoPago(publicKey, { locale: "es-CO", ...(nonce && { deviceProfileCspNonce: nonce }) });
    mp.bricks().create("cardPayment", CONTAINER_ID, {
      initialization: brickEmail ? { amount: amountCop, payer: { email: brickEmail } } : { amount: amountCop },
      customization: {
        visual: {
          texts: { formSubmit: `Suscribirme y pagar ${cop(amountCop)}` },
          style: {
            customVariables: {
              baseColor: "#7C3AED",
              baseColorFirstVariant: "#5B21B6",
              baseColorSecondVariant: "#4C1D95",
              borderRadiusMedium: "12px",
              borderRadiusLarge: "12px",
            },
          },
        },
        // B-18: solo crédito; Suscripciones de Mercado Pago no lista débito en Colombia.
        paymentMethods: { minInstallments: 1, maxInstallments: 1, types: { included: ["credit_card"] } },
      },
      callbacks: {
        onReady: () => { if (!cancelled) { setBrickReady(true); setPhase("ready"); } },
        onError: () => { if (!cancelled) setLoadError(true); },
        // Solo el token (no el número ni el CVV, que el navegador nunca nos entrega) llega a nuestro servidor.
        onSubmit: async (card: { token?: string }) => {
          const { values: v, terms: accepted } = latest.current;
          setError(null);
          setFieldErrors({});
          setPhase("processing");
          let res: CardCheckoutResult;
          try {
            res = await subscribeWithCardAction(slug, {
              name: v.name, email: v.email, phone: v.phone, website: v.website, terms: accepted,
              cardToken: card.token, attemptKey: attempt.current,
            });
          } catch {
            fail("No pudimos comunicarnos con el servidor. No se hizo ningún cobro; inténtalo de nuevo.");
            throw new Error("submit_failed"); // rechaza la promesa: el Brick vuelve a habilitar su botón
          }
          if (res.status === "approved" || res.status === "pending") {
            if (res.status === "pending") setPhase("confirming");
            // Se deja la fase «procesando/confirmando» hasta que la navegación termine.
            setTimeout(() => router.replace(res.url), res.status === "pending" ? 1200 : 0);
            return;
          }
          // Un rechazo es otro intento (el token es de un solo uso y el pagador probará otra tarjeta).
          if (res.retry === "new") attempt.current = crypto.randomUUID();
          fail(res.error, res.fieldErrors);
          throw new Error("submit_rejected");
        },
      },
    }).then((c) => {
      if (cancelled) c.unmount(); else controller = c;
    }).catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; controller?.unmount(); };
  }, [sdkReady, publicKey, amountCop, slug, router, fail, brickEmail]);

  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((s) => ({ ...s, [k]: e.target.value }));
  // Al salir del campo de correo con uno válido y distinto, se recrea el Brick con ese correo.
  // (El pagador toca el Brick después de este campo, así que el blur ocurre antes de enviar.)
  const syncBrickEmail = () => {
    const valid = normalizeEmail(values.email);
    if (!valid || valid === brickEmail || phase === "processing" || phase === "confirming") return;
    setBrickEmail(valid);
    setBrickReady(false);
    setPhase("loading");
  };
  const busy = phase === "processing" || phase === "confirming";

  return (
    <div className="space-y-4">
      <Script src={SDK_URL} strategy="afterInteractive" onReady={() => setSdkReady(true)} onError={() => setLoadError(true)} />

      <p className="flex items-start gap-2 rounded-xl bg-[#F5F3FF] p-3 text-sm font-semibold text-[#4C1D95]">
        <CreditCard aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>Por ahora solo aceptamos tarjeta de crédito.</span>
      </p>

      {sandbox && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-bold">Modo de prueba</p>
          <p className="mt-0.5">Usa el correo del comprador de prueba y una tarjeta de crédito de prueba. No se hace ningún cobro real.</p>
        </div>
      )}

      <AuthField label="Nombre completo" name="name" id="name" autoComplete="name" enterKeyHint="next" required value={values.name} onChange={set("name")} error={fieldErrors.name} disabled={busy} />
      <AuthField label="Correo" name="email" id="email" type="email" autoComplete="email" inputMode="email" enterKeyHint="next"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={values.email} onChange={set("email")} onBlur={syncBrickEmail} error={fieldErrors.email} disabled={busy}
        hint={sandbox ? "En modo de prueba, el correo del comprador de prueba de Mercado Pago." : "Aquí te enviaremos la confirmación de tu primer pago."} />
      <AuthField label="Celular (opcional)" name="phone" id="phone" type="tel" autoComplete="tel" inputMode="tel" enterKeyHint="next" value={values.phone} onChange={set("phone")} error={fieldErrors.phone} disabled={busy}
        placeholder="300 123 4567" />

      {/* Honeypot: invisible para personas; un bot que lo llene es rechazado en el servidor. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>No llenar este campo<input name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} /></label>
      </div>

      <CheckoutLegalNote merchantName={merchantName} gateway="mercadopago" />

      <div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl py-1.5 text-sm">
          <input id="card-terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} disabled={busy}
            aria-invalid={fieldErrors.terms ? true : undefined} aria-describedby={fieldErrors.terms ? "card-terms-msg" : undefined}
            className="mt-0.5 size-6 shrink-0 accent-[#7C3AED]" />
          <span>
            Acepto las condiciones de esta suscripción y autorizo el tratamiento de mis datos personales para gestionarla (Ley 1581 de 2012). Puedo cancelar cuando quiera.
          </span>
        </label>
        {fieldErrors.terms && (
          <p id="card-terms-msg" className="mt-1 flex items-start gap-1.5 text-sm text-red-700">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{fieldErrors.terms}</span>
          </p>
        )}
        <p className="mt-1 text-sm text-slate-700">Te enviaremos un correo de confirmación.</p>
      </div>

      {/* Estados anunciados a lectores de pantalla. */}
      <div aria-live="polite" className="space-y-2">
        {phase === "loading" && !loadError && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-[#F5F3FF] p-3 text-sm text-[#4C1D95]">
            <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> Cargando el formulario seguro de pago…
          </p>
        )}
        {phase === "processing" && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-[#F5F3FF] p-3 text-sm text-[#4C1D95]">
            <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> Procesando tu pago… no cierres esta página.
          </p>
        )}
        {phase === "confirming" && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> Estamos confirmando tu primer pago. Te llevamos a tu suscripción…
          </p>
        )}
      </div>

      <div ref={alertRef} tabIndex={-1} className="outline-none">
        {loadError && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>No pudimos cargar el formulario de pago. Revisa tu conexión, desactiva bloqueadores de contenido y recarga la página.</span>
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{error}</span>
          </p>
        )}
      </div>

      {/* Formulario seguro de Mercado Pago: las tarjetas se escriben dentro de su iframe, no en Lotus. */}
      <div id={CONTAINER_ID} aria-label="Datos de la tarjeta" className={brickReady ? "" : "min-h-24"} />

      <ul className="space-y-1.5 text-sm text-slate-700">
        <li className="flex items-start gap-2"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-[#5B21B6]" /> Lotus no ve ni guarda los datos de tu tarjeta.</li>
        <li className="flex items-start gap-2"><CalendarX aria-hidden className="mt-0.5 size-4 shrink-0 text-[#5B21B6]" /> Puedes cancelar cuando quieras.</li>
      </ul>
    </div>
  );
}
