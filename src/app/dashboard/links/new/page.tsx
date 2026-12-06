import Link from "next/link";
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
      actions={<Link href="/dashboard/links" className="min-h-11 rounded-xl border border-[#C9C2E8] px-4 py-2.5 text-sm font-semibold text-[#5B21B6]">← Mis links</Link>}
    >
      <LinkForm merchantName={business} />
    </AppShell>
  );
}
