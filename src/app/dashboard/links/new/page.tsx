import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/dashboard/AppShell";
import { LinkForm } from "@/components/links/LinkForm";
import { PlanNotices } from "@/components/plan/PlanNotices";
import { getPlan } from "@/lib/payments/billing";
import { decideNewLink } from "@/lib/plan/limits";
import { countActiveLinks, loadPlanContext } from "@/lib/plan/server";
import { requireMerchant } from "@/lib/links/server";

export const metadata = { title: "Nuevo link de suscripción — Lotus" };

export default async function NewLinkPage() {
  const { business, sb, userId } = await requireMerchant();
  const { plan, usage } = await loadPlanContext(sb, userId);
  // B-23: sin cupo no se muestra el formulario; se abre la alerta del plan en la lista de links. La acción del
  // servidor sigue aplicando el límite aunque alguien llegue aquí por otro camino.
  if (getPlan(plan.planId).maxActiveLinks !== null) {
    const active = await countActiveLinks(sb, userId);
    if (active !== null && !decideNewLink(plan.planId, active).allowed) redirect("/dashboard/links?limite=links");
  }
  return (
    <AppShell
      business={business}
      active="links"
      title="Nuevo link de suscripción"
      subtitle="Define cuánto, cada cuánto y cuántas veces. Compártelo y tus clientes se suscriben solos."
      actions={<Link href="/dashboard/links" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]"><ArrowLeft aria-hidden className="h-4 w-4" />Mis links</Link>}
    >
      <PlanNotices planId={plan.planId} usage={usage} simulating={plan.simulating} />
      <LinkForm merchantName={business} planId={plan.planId} />
    </AppShell>
  );
}
