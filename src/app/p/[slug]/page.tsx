import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Lock, PauseCircle } from "lucide-react";
import { CardCheckout } from "@/components/links/CardCheckout";
import { CheckoutForm } from "@/components/links/CheckoutForm";
import { CheckoutSummary } from "@/components/links/CheckoutSummary";
import { loadPublicLink } from "@/lib/links/public";
import { summarizeTerms } from "@/lib/links/model";
import { getPaymentProvider } from "@/lib/payments";
import { cop } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const link = await loadPublicLink((await params).slug);
  if (!link) return { title: "Link no disponible — Lotus", robots: { index: false } };
  const terms = summarizeTerms(link);
  return {
    title: `${link.title} — ${link.merchantName}`,
    description: `${cop(link.amountCop)} ${terms.cadence}. ${terms.chargesLabel}.`,
    robots: { index: false, follow: false },
    openGraph: { title: `${link.title} — ${link.merchantName}`, description: `${cop(link.amountCop)} ${terms.cadence} · ${terms.chargesLabel}` },
  };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = (parts.length > 1 ? [parts[0], parts[1]] : [parts[0] ?? ""]).map((w) => Array.from(w)[0] ?? "");
  return letters.join("").toUpperCase() || "L";
}

export default async function PublicCheckoutPage({ params }: Props) {
  const { slug } = await params;
  const link = await loadPublicLink(slug);
  if (!link) notFound();
  const provider = getPaymentProvider();
  // Con una pasarela que cobra con tarjeta, el formulario seguro de Mercado Pago; con el mock, la simulación de siempre.
  const useCardForm = provider.id === "mercadopago";
  const publicKey = process.env.MP_PUBLIC_KEY?.trim() ?? ""; // llave PÚBLICA: puede viajar al navegador

  return (
    <div className="min-h-dvh bg-[#ECE9F7] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5 sm:py-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[#7C3AED] text-sm font-extrabold text-white">{initials(link.merchantName)}</span>
            <p className="min-w-0 truncate font-extrabold text-[#131022]">{link.merchantName}</p>
          </div>
          <p className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-700">
            <Lock aria-hidden className="size-3.5" /> Pago seguro con Lotus
          </p>
        </header>
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          <section aria-label="Resumen de la suscripción" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
            <CheckoutSummary link={link} />
          </section>
          <section aria-label="Tus datos" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
            {link.status === "activo" ? (
              <>
                <h1 className="mb-4 text-lg font-extrabold">Suscríbete</h1>
                {useCardForm ? (
                  publicKey ? (
                    <CardCheckout slug={link.slug} amountCop={link.amountCop} merchantName={link.merchantName} publicKey={publicKey} sandbox={provider.sandbox} />
                  ) : (
                    <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Los pagos con tarjeta todavía no están habilitados en este entorno. Avísale a quien te envió el link.</p>
                  )
                ) : (
                  <CheckoutForm slug={link.slug} amountCop={link.amountCop} merchantName={link.merchantName} sandbox={provider.sandbox} supportsSimulation={provider.supportsSimulation} />
                )}
              </>
            ) : (
              <div role="status" className="py-4 text-center">
                <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-[#F5F3FF] text-[#7C3AED]"><PauseCircle className="size-7" /></span>
                <h1 className="mt-4 text-lg font-extrabold">Este link está en pausa</h1>
                <p className="mx-auto mt-2 max-w-sm text-sm text-slate-700">{link.merchantName} no está recibiendo nuevas suscripciones por ahora. Escríbele directamente para saber cuándo volverá a estar disponible.</p>
              </div>
            )}
          </section>
        </div>
        <p className="mt-5 text-center text-xs text-slate-700">Pagos procesados por Lotus · Beta</p>
      </div>
    </div>
  );
}
