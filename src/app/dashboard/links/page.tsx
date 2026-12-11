import Link from "next/link";
import { Copy, Eye, Link as LinkIcon, Pause, Play, Plus } from "lucide-react";
import { AppShell } from "@/components/dashboard/AppShell";
import { CopyButton } from "@/components/links/CopyButton";
import { FilterChips } from "@/components/links/FilterChips";
import { KpiGrid } from "@/components/links/KpiGrid";
import { ShareLinkButton, WhatsAppShareLink } from "@/components/links/ShareLinkButton";
import { StatusBadge } from "@/components/links/StatusBadge";
import { SubmitButton } from "@/components/links/SubmitButton";
import { LimitRedirectDialog } from "@/components/plan/LimitRedirectDialog";
import { PlanNotices } from "@/components/plan/PlanNotices";
import { loadPlanContext } from "@/lib/plan/server";
import { duplicateLinkAction, setLinkStatusAction } from "./actions";
import { loadApprovedCharges, loadLinks, loadSubscriptions, rollup } from "@/lib/links/queries";
import { publicOrigin, requireMerchant } from "@/lib/links/server";
import { summarizeTerms } from "@/lib/links/model";
import { cop, num } from "@/lib/format";

export const metadata = { title: "Links de pago — Lotus" };

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-3 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]";
const FILTERS = [["", "Vigentes"], ["activo", "Activos"], ["pausado", "Pausados"], ["archivado", "Archivados"]] as const;

export default async function LinksPage({ searchParams }: { searchParams: Promise<{ estado?: string; limite?: string }> }) {
  const { business, sb, userId } = await requireMerchant();
  const { estado, limite } = await searchParams;
  const [links, subs, charges, origin, { plan, usage }] = await Promise.all([
    loadLinks(sb), loadSubscriptions(sb), loadApprovedCharges(sb), publicOrigin(), loadPlanContext(sb, userId),
  ]);
  const totals = rollup(subs, charges);
  const filter = estado === "pausado" || estado === "archivado" || estado === "activo" ? estado : "";
  const shown = links.filter((l) => (filter ? l.status === filter : l.status !== "archivado"));

  return (
    <AppShell
      business={business}
      active="links"
      title="Links de pago"
      subtitle="Cobros recurrentes que compartes por WhatsApp, correo o redes."
      actions={
        <Link href="/dashboard/links/new" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-sm font-bold text-white hover:bg-[#6D28D9]">
          <Plus aria-hidden className="h-4 w-4" /> Nuevo link
        </Link>
      }
    >
      <PlanNotices planId={plan.planId} usage={usage} simulating={plan.simulating} reason={limite === "error" ? limite : undefined} />
      <LimitRedirectDialog planId={plan.planId} />

      <KpiGrid items={[
        { label: "Suscriptores activos", value: num(totals.active), hint: "en todos tus links" },
        { label: "Ingreso mensual recurrente", value: cop(totals.mrr), hint: "estimado, antes de comisiones" },
        { label: "Cobrado (bruto)", value: cop(totals.gross), hint: `${num(totals.charges)} cuotas aprobadas` },
        { label: "Recibes (neto estimado)", value: cop(totals.net), hint: `comisiones ${cop(totals.fees)}` },
      ]} />

      <FilterChips
        label="Filtrar links por estado"
        items={FILTERS.map(([k, label]) => ({ href: k ? `/dashboard/links?estado=${k}` : "/dashboard/links", label, active: filter === k }))}
      />

      {shown.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-[#D9D3F0] sm:p-10">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F5F3FF] text-[#7C3AED]">
            <LinkIcon aria-hidden className="h-6 w-6" />
          </span>
          <p className="mt-4 text-lg font-extrabold">{links.length === 0 ? "Crea tu primer link de suscripción" : "No hay links en esta vista"}</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-700">
            {links.length === 0
              ? "Elige el valor, la frecuencia y cuántas veces se cobra. Lotus te da un link para compartir y tus clientes se suscriben solos."
              : "Prueba con otro filtro o crea un link nuevo."}
          </p>
          <Link href="/dashboard/links/new" className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-6 text-sm font-bold text-white hover:bg-[#6D28D9]">
            <Plus aria-hidden className="h-4 w-4" /> {links.length === 0 ? "Crear link" : "Nuevo link"}
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((l) => {
            const terms = summarizeTerms({ amountCop: Number(l.amount_cop), frequency: l.frequency, installments: l.installments });
            const mine = subs.filter((s) => s.link_id === l.id);
            const r = rollup(mine, charges.filter((c) => c.link_id === l.id));
            const url = `${origin}/p/${l.slug}`;
            const archived = l.status === "archivado";
            const toggle = l.status === "activo" ? { to: "pausado", label: "Pausar", Icon: Pause } : l.status === "pausado" ? { to: "activo", label: "Reanudar", Icon: Play } : null;
            return (
              <li key={l.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/dashboard/links/${l.id}`} className="min-w-0 flex-1 break-words text-base font-extrabold hover:text-[#5B21B6]">{l.title}</Link>
                  <StatusBadge status={l.status} />
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  <span className="whitespace-nowrap tabular-nums">{cop(Number(l.amount_cop))}</span> {terms.cadence} · {terms.chargesLabel}
                  {terms.totalCop !== null && <> · total <span className="whitespace-nowrap tabular-nums">{cop(terms.totalCop)}</span></>}
                </p>

                {!archived && (
                  <div className="mt-3 flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate rounded-xl bg-[#F5F3FF] px-3 py-3 font-mono text-xs text-[#4C1D95]" title={url}>
                      {url.replace(/^https?:\/\//, "")}
                    </p>
                    <CopyButton text={url} iconOnly label="Copiar link" />
                  </div>
                )}

                <dl className="mt-3 grid grid-cols-[0.9fr_1.1fr_1.6fr] gap-2 md:grid-cols-3">
                  {[["Activos", num(r.active)], ["Suscriptores", num(mine.length)], ["Cobrado", cop(r.gross)]].map(([k, v]) => (
                    <div key={k} className="min-w-0 rounded-xl bg-slate-50 px-2 py-2 md:px-3">
                      <dt className="text-xs font-semibold text-slate-700">{k}</dt>
                      <dd className="whitespace-nowrap text-sm font-bold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-3 flex flex-col gap-2 md:flex-row md:flex-wrap">
                  {!archived && (
                    <div className="grid grid-cols-1 gap-2 md:flex">
                      <ShareLinkButton url={url} title={l.title} className="w-full md:w-auto" />
                      <WhatsAppShareLink url={url} title={l.title} className="hidden md:inline-flex" />
                    </div>
                  )}
                  <div className={`grid gap-2 md:flex ${archived || !toggle ? "grid-cols-2" : "grid-cols-3"}`}>
                    <Link href={`/dashboard/links/${l.id}`} className={BTN}><Eye aria-hidden className="h-4 w-4" />Detalle</Link>
                    {toggle && (
                      <form action={setLinkStatusAction}>
                        <input type="hidden" name="id" value={l.id} /><input type="hidden" name="status" value={toggle.to} />
                        <SubmitButton icon={<toggle.Icon aria-hidden className="h-4 w-4" />} pendingLabel="…">{toggle.label}</SubmitButton>
                      </form>
                    )}
                    <form action={duplicateLinkAction}>
                      <input type="hidden" name="id" value={l.id} />
                      <SubmitButton icon={<Copy aria-hidden className="h-4 w-4" />} pendingLabel="Duplicando…">Duplicar</SubmitButton>
                    </form>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
