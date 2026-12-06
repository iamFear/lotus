import type { Metadata } from "next";
import { notFound } from "next/navigation";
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

export default async function PublicCheckoutPage({ params }: Props) {
  const { slug } = await params;
  const link = await loadPublicLink(slug);
  if (!link) notFound();
  const provider = getPaymentProvider();

  return (
    <div className="min-h-screen bg-[#ECE9F7] px-4 py-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#7C3AED] font-black text-white">◈</div>
          <span className="font-extrabold">Lotus</span>
          <span className="text-xs text-slate-600">· cobros recurrentes</span>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <section aria-label="Resumen de la suscripción" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
            <CheckoutSummary link={link} />
          </section>
          <section aria-label="Tus datos" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
            {link.status === "activo" ? (
              <>
                <h1 className="mb-4 text-lg font-extrabold">Suscríbete</h1>
                <CheckoutForm slug={link.slug} amountCop={link.amountCop} sandbox={provider.sandbox} supportsSimulation={provider.supportsSimulation} />
              </>
            ) : (
              <div role="status">
                <h1 className="text-lg font-extrabold">Este link está en pausa</h1>
                <p className="mt-2 text-sm text-slate-700">{link.merchantName} no está recibiendo nuevas suscripciones por ahora. Escríbele directamente para saber cuándo volverá a estar disponible.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
