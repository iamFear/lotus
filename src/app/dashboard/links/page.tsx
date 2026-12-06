import Link from "next/link";
import { AppShell } from "@/components/dashboard/AppShell";
import { CopyButton } from "@/components/links/CopyButton";
import { StatusBadge } from "@/components/links/StatusBadge";
import { duplicateLinkAction, setLinkStatusAction } from "./actions";
import { loadApprovedCharges, loadLinks, loadSubscriptions, rollup } from "@/lib/links/queries";
import { publicOrigin, requireMerchant } from "@/lib/links/server";
import { summarizeTerms } from "@/lib/links/model";
import { cop, num } from "@/lib/format";

export const metadata = { title: "Links de pago — Lotus" };

const BTN = "min-h-11 rounded-xl border border-[#C9C2E8] bg-white px-3 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]";

export default async function LinksPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { business, sb } = await requireMerchant();
  const { estado } = await searchParams;
  const [links, subs, charges, origin] = await Promise.all([
    loadLinks(sb), loadSubscriptions(sb), loadApprovedCharges(sb), publicOrigin(),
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
      actions={<Link href="/dashboard/links/new" className="min-h-11 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#6D28D9]">+ Nuevo link</Link>}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Suscriptores activos", num(totals.active), "en todos tus links"],
          ["Ingreso mensual recurrente", cop(totals.mrr), "estimado, antes de comisión"],
          ["Cobrado (bruto)", cop(totals.gross), `${num(totals.charges)} cuotas aprobadas`],
          ["Recibes (neto estimado)", cop(totals.net), `comisión Lotus ${cop(totals.fees)}`],
        ].map(([k, v, s]) => (
          <div key={k} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
            <p className="text-xs font-semibold text-slate-700">{k}</p>
            <p className="mt-1 text-xl font-extrabold">{v}</p>
            <p className="text-xs text-slate-600">{s}</p>
          </div>
        ))}
      </div>

      <nav aria-label="Filtrar links por estado" className="flex gap-1">
        {[["", "Vigentes"], ["activo", "Activos"], ["pausado", "Pausados"], ["archivado", "Archivados"]].map(([k, label]) => (
          <Link key={k} href={k ? `/dashboard/links?estado=${k}` : "/dashboard/links"} aria-current={filter === k ? "page" : undefined}
            className={`min-h-11 rounded-lg px-3 py-2.5 text-sm font-semibold ${filter === k ? "bg-[#7C3AED] text-white" : "bg-white text-[#5B21B6] ring-1 ring-[#D9D3F0]"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-[#D9D3F0]">
          <p className="text-lg font-extrabold">{links.length === 0 ? "Crea tu primer link de suscripción" : "No hay links en esta vista"}</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-700">
            Elige el valor, la frecuencia y cuántas veces se cobra. Lotus te da un link para compartir y tus clientes se suscriben solos.
          </p>
          {links.length === 0 && (
            <Link href="/dashboard/links/new" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#7C3AED] px-5 text-sm font-bold text-white hover:bg-[#6D28D9]">Crear link</Link>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((l) => {
            const terms = summarizeTerms({ amountCop: Number(l.amount_cop), frequency: l.frequency, installments: l.installments });
            const mine = subs.filter((s) => s.link_id === l.id);
            const r = rollup(mine, charges.filter((c) => c.link_id === l.id));
            const url = `${origin}/p/${l.slug}`;
            return (
              <li key={l.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/dashboard/links/${l.id}`} className="break-words text-base font-extrabold hover:text-[#5B21B6]">{l.title}</Link>{" "}
                    <StatusBadge status={l.status} />
                    <p className="mt-1 text-sm text-slate-700">
                      {cop(Number(l.amount_cop))} {terms.cadence} · {terms.chargesLabel}
                      {terms.totalCop !== null && <> · total {cop(terms.totalCop)}</>}
                    </p>
                    <p className="mt-1 break-all text-xs text-slate-600">{url}</p>
                  </div>
                  <dl className="grid grid-cols-3 gap-4 text-right text-sm">
                    <div><dt className="text-xs text-slate-600">Activos</dt><dd className="font-bold">{num(r.active)}</dd></div>
                    <div><dt className="text-xs text-slate-600">Suscriptores</dt><dd className="font-bold">{num(mine.length)}</dd></div>
                    <div><dt className="text-xs text-slate-600">Cobrado</dt><dd className="font-bold">{cop(r.gross)}</dd></div>
                  </dl>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/dashboard/links/${l.id}`} className={`${BTN} inline-flex items-center`}>Ver detalle</Link>
                  {l.status !== "archivado" && <CopyButton text={url} />}
                  {l.status === "activo" && <form action={setLinkStatusAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="status" value="pausado" /><button className={BTN}>Pausar</button></form>}
                  {l.status === "pausado" && <form action={setLinkStatusAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="status" value="activo" /><button className={BTN}>Reanudar</button></form>}
                  <form action={duplicateLinkAction}><input type="hidden" name="id" value={l.id} /><button className={BTN}>Duplicar</button></form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
