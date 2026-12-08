import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/dashboard/AppShell";
import { LinkForm } from "@/components/links/LinkForm";
import { requireMerchant } from "@/lib/links/server";

export const metadata = { title: "Nuevo link de suscripción — Lotus" };

export default async function NewLinkPage() {
  const { business } = await requireMerchant();
  return (
    <AppShell
      business={business}
      active="links"
      title="Nuevo link de suscripción"
      subtitle="Define cuánto, cada cuánto y cuántas veces. Compártelo y tus clientes se suscriben solos."
      actions={<Link href="/dashboard/links" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]"><ArrowLeft aria-hidden className="h-4 w-4" />Mis links</Link>}
    >
      <LinkForm merchantName={business} />
    </AppShell>
  );
}
