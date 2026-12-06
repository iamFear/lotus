import Link from "next/link";
import { AppShell } from "@/components/dashboard/AppShell";
import { SubscribersTable } from "@/components/links/SubscribersTable";
import { loadLinks, loadSubscriptions, rollup } from "@/lib/links/queries";
import { requireMerchant } from "@/lib/links/server";
import { cop, num } from "@/lib/format";

export const metadata = { title: "Suscriptores — Lotus" };

const STATES = [["", "Todos"], ["activa", "Activos"], ["completada", "Completados"], ["cancelada", "Cancelados"]] as const;

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<{ estado?: string; q?: string }> }) {
  const { business, sb } = await requireMerchant();
  const { estado, q } = await searchParams;
  const [links, subs] = await Promise.all([loadLinks(sb), loadSubscriptions(sb)]);
  const titles = Object.fromEntries(links.map((l) => [l.id, l.title]));

  const filter = STATES.some(([k]) => k === estado) ? (estado ?? "") : "";
  const needle = (q ?? "").trim().toLowerCase().slice(0, 100);
  const shown = subs.filter((s) =>
    (!filter || s.status === filter) &&
    (!needle || `${s.payer_name} ${s.payer_email} ${s.payer_phone ?? ""} ${titles[s.link_id] ?? ""}`.toLowerCase().includes(needle)));
  const totals = rollup(subs, []);
  const counts = (st: string) => subs.filter((s) => s.status === st).length;

  return (
    <AppShell
      business={business}
      active="suscriptores"
      title="Suscriptores"
      subtitle="Las personas que se suscribieron a tus links."
      actions={
        <form className="flex w-full gap-2 md:w-auto" role="search">
          {filter && <input type="hidden" name="estado" value={filter} />}
          <input name="q" defaultValue={q ?? ""} aria-label="Buscar suscriptor" placeholder="Buscar nombre, correo, link…"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#C9C2E8] px-3 text-sm outline-none focus:border-[#7C3AED] md:w-64 md:flex-none" />
          <button className="min-h-11 rounded-xl bg-[#7C3AED] px-4 text-sm font-bold text-white hover:bg-[#6D28D9]">Buscar</button>
        </form>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Activos", num(counts("activa")), "pagando ahora"],
          ["Ingreso mensual recurrente", cop(totals.mrr), "estimado, antes de comisión"],
          ["Completados", num(counts("completada")), "pagaron todas sus cuotas"],
          ["Cancelados", num(counts("cancelada")), "dejaron de pagar"],
        ].map(([k, v, s]) => (
          <div key={k} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
            <p className="text-xs font-semibold text-slate-700">{k}</p>
            <p className="mt-1 text-xl font-extrabold">{v}</p>
            <p className="text-xs text-slate-600">{s}</p>
          </div>
        ))}
      </div>

      <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-1">
        {STATES.map(([k, label]) => (
          <Link key={k} href={`/dashboard/suscriptores?${new URLSearchParams({ ...(k ? { estado: k } : {}), ...(needle ? { q: needle } : {}) })}`}
            aria-current={filter === k ? "page" : undefined}
            className={`min-h-11 rounded-lg px-3 py-2.5 text-sm font-semibold ${filter === k ? "bg-[#7C3AED] text-white" : "bg-white text-[#5B21B6] ring-1 ring-[#D9D3F0]"}`}>
            {label}
          </Link>
        ))}
      </nav>

      <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#D9D3F0]">
        <p className="p-4 font-bold">{num(shown.length)} suscriptor{shown.length === 1 ? "" : "es"}</p>
        <SubscribersTable subs={shown} linkTitles={titles}
          emptyText={subs.length === 0 ? "Aún no tienes suscriptores. Crea un link y compártelo." : "Sin resultados para este filtro."} />
      </section>
    </AppShell>
  );
}
