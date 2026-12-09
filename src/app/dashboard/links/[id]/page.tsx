import Link from "next/link";
import { Archive, ArrowLeft, Copy, ExternalLink, Pause, Play, RotateCcw } from "lucide-react";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/dashboard/AppShell";
import { CheckoutSummary } from "@/components/links/CheckoutSummary";
import { CopyButton } from "@/components/links/CopyButton";
import { EditLinkForm } from "@/components/links/EditLinkForm";
import { KpiGrid } from "@/components/links/KpiGrid";
import { ShareLinkButton, WhatsAppShareLink } from "@/components/links/ShareLinkButton";
import { StatusBadge } from "@/components/links/StatusBadge";
import { SubmitButton } from "@/components/links/SubmitButton";
import { SubscribersTable } from "@/components/links/SubscribersTable";
import { duplicateLinkAction, setLinkStatusAction } from "../actions";
import { LINK_COLUMNS, loadApprovedCharges, rollup, type LinkRow } from "@/lib/links/queries";
import { loadSubscriptionsRetryingCancels } from "@/lib/links/subscriptions";
import { publicOrigin, requireMerchant } from "@/lib/links/server";
import { cop, num, shortDate } from "@/lib/format";

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]";
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export const metadata = { title: "Detalle del link — Lotus" };

export default async function LinkDetailPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string }> }) {
  const { id } = await params;
  const { nuevo } = await searchParams;
  if (!isUuid(id)) notFound();

  const { sb, business } = await requireMerchant();
  const { data: link } = await sb.from("payment_links").select(LINK_COLUMNS).eq("id", id)
    .maybeSingle<LinkRow>();
  if (!link) notFound();

  const [subs, charges, origin] = await Promise.all([
    loadSubscriptionsRetryingCancels(sb, { linkId: id }), loadApprovedCharges(sb, { linkId: id, limit: 50 }), publicOrigin(),
  ]);
  const r = rollup(subs, charges);
  const url = `${origin}/p/${link.slug}`;
  const archived = link.status === "archivado";
  const names: Record<string, string> = Object.fromEntries(subs.map((s) => [s.id, s.payer_name]));

  return (
    <AppShell
      business={business}
      active="links"
      title={link.title}
      subtitle={`Creado el ${shortDate(link.created_at).split(",")[0]}`}
      actions={<Link href="/dashboard/links" className={BTN}><ArrowLeft aria-hidden className="h-4 w-4" />Mis links</Link>}
    >
      {nuevo && (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-100">
          ¡Listo! Tu link está creado. Compártelo con tus clientes para que se suscriban.
        </p>
      )}

      <section aria-label="Compartir" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Link para tus clientes</h2>
          <StatusBadge status={link.status} />
        </div>
        {!archived && (
          <>
            <div className="mt-3 flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate rounded-xl bg-[#F5F3FF] px-3 py-3 font-mono text-xs font-semibold text-[#4C1D95] sm:text-sm" title={url}>{url.replace(/^https?:\/\//, "")}</p>
              <CopyButton text={url} iconOnly label="Copiar link" />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <ShareLinkButton url={url} title={link.title} />
              <WhatsAppShareLink url={url} title={link.title} />
              <a href={`/p/${link.slug}`} target="_blank" rel="noopener noreferrer" className={BTN}>
                <ExternalLink aria-hidden className="h-4 w-4" />Abrir página pública<span className="sr-only"> (pestaña nueva)</span>
              </a>
            </div>
          </>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex sm:flex-wrap">
          {link.status === "activo" && <form action={setLinkStatusAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="pausado" /><SubmitButton icon={<Pause aria-hidden className="h-4 w-4" />}>Pausar</SubmitButton></form>}
          {link.status === "pausado" && <form action={setLinkStatusAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="activo" /><SubmitButton icon={<Play aria-hidden className="h-4 w-4" />}>Reanudar</SubmitButton></form>}
          <form action={duplicateLinkAction}><input type="hidden" name="id" value={id} /><SubmitButton icon={<Copy aria-hidden className="h-4 w-4" />} pendingLabel="Duplicando…">Duplicar</SubmitButton></form>
          {!archived && (
            <form action={setLinkStatusAction}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="archivado" />
              <SubmitButton icon={<Archive aria-hidden className="h-4 w-4" />} className="border-red-200 text-red-700 hover:bg-red-50">Archivar</SubmitButton>
            </form>
          )}
          {archived && <form action={setLinkStatusAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="pausado" /><SubmitButton icon={<RotateCcw aria-hidden className="h-4 w-4" />}>Restaurar (queda pausado)</SubmitButton></form>}
        </div>
        {link.status === "pausado" && <p className="mt-3 text-xs text-slate-700">Pausado: nadie puede suscribirse, pero tus suscriptores actuales siguen pagando.</p>}
      </section>

      <KpiGrid items={[
        { label: "Suscriptores activos", value: num(r.active), hint: `${num(subs.length)} en total` },
        { label: "Ingreso mensual recurrente", value: cop(r.mrr), hint: "estimado, antes de comisiones" },
        { label: "Cobrado (bruto)", value: cop(r.gross), hint: `${num(r.charges)} cuotas aprobadas` },
        { label: "Recibes (neto estimado)", value: cop(r.net), hint: `comisiones ${cop(r.fees)}` },
      ]} />

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-label="Suscriptores" className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#D9D3F0] lg:col-span-2">
          <h2 className="p-4 font-bold">Suscriptores · {num(subs.length)}</h2>
          <SubscribersTable subs={subs} emptyText="Aún no tienes suscriptores. Comparte el link para recibir el primero." />
        </section>

        <div className="space-y-4">
          <section aria-label="Vista previa" className="rounded-2xl bg-white p-4 sm:p-5 shadow-sm ring-1 ring-[#D9D3F0]">
            <p className="mb-3 inline-block rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-bold text-[#5B21B6]">Lo que ve tu cliente</p>
            <CheckoutSummary link={{ title: link.title, description: link.description, amountCop: Number(link.amount_cop), frequency: link.frequency, installments: link.installments, merchantName: business }} />
          </section>
          {!archived && (
            <section aria-label="Editar" className="rounded-2xl bg-white p-4 sm:p-5 shadow-sm ring-1 ring-[#D9D3F0]">
              <h2 className="font-bold">Editar nombre y descripción</h2>
              <p className="mb-3 mt-1 text-xs text-slate-600">El valor, la frecuencia y el número de cobros no se pueden cambiar: tus clientes ya los aceptaron. Para cambiarlos, duplica el link.</p>
              <EditLinkForm id={id} title={link.title} description={link.description ?? ""} />
            </section>
          )}
        </div>
      </div>

      <section aria-label="Cuotas cobradas" className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#D9D3F0]">
        <h2 className="p-4 font-bold">Últimas cuotas cobradas</h2>
        {charges.length === 0 && <p className="px-4 pb-8 pt-2 text-center text-sm text-slate-600 md:hidden">Todavía no hay cuotas cobradas.</p>}
        <ul className="divide-y divide-slate-100 md:hidden">
          {charges.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{names[c.subscription_id] ?? "—"}</p>
                <p className="text-xs text-slate-600">Cuota #{c.installment_no} · {shortDate(c.paid_at ?? c.created_at)}</p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="whitespace-nowrap text-sm font-bold">{cop(Number(c.net_cop))}</p>
                <p className="whitespace-nowrap text-xs text-slate-600">de {cop(Number(c.amount_cop))}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="nice-scroll hidden overflow-x-auto md:block">
          <table className="w-full min-w-[620px] text-sm tabular-nums">
            <thead><tr className="bg-slate-50 text-left text-xs uppercase text-slate-700">
              <th scope="col" className="px-4 py-2">Fecha</th><th scope="col" className="px-4 py-2">Suscriptor</th><th scope="col" className="px-4 py-2">Cuota</th>
              <th scope="col" className="px-4 py-2 text-right">Cobrado</th><th scope="col" className="px-4 py-2 text-right">Comisiones</th><th scope="col" className="px-4 py-2 text-right">Recibes</th>
            </tr></thead>
            <tbody>
              {charges.map((c) => (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5 text-slate-700">{shortDate(c.paid_at ?? c.created_at)}</td>
                  <td className="px-4 py-2.5">{names[c.subscription_id] ?? "—"}</td>
                  <td className="px-4 py-2.5">#{c.installment_no}</td>
                  <td className="px-4 py-2.5 text-right">{cop(Number(c.amount_cop))}</td>
                  <td className="px-4 py-2.5 text-right text-slate-700">− {cop(Number(c.fee_cop))}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{cop(Number(c.net_cop))}</td>
                </tr>
              ))}
              {charges.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-600">Todavía no hay cuotas cobradas.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
