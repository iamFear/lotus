import { Search } from "lucide-react";
import { FilterChips } from "@/components/links/FilterChips";
import { KpiGrid } from "@/components/links/KpiGrid";
import { AppShell } from "@/components/dashboard/AppShell";
import { SubscribersTable } from "@/components/links/SubscribersTable";
import { loadLinks, rollup } from "@/lib/links/queries";
import { loadSubscriptionsRetryingCancels } from "@/lib/links/subscriptions";
import { requireMerchant } from "@/lib/links/server";
import { cop, num } from "@/lib/format";

export const metadata = { title: "Suscriptores — Lotus" };

const STATES = [["", "Todos"], ["activa", "Activos"], ["completada", "Completados"], ["cancelada", "Cancelados"]] as const;

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<{ estado?: string; q?: string }> }) {
  const { business, sb } = await requireMerchant();
  const { estado, q } = await searchParams;
  const [links, subs] = await Promise.all([loadLinks(sb), loadSubscriptionsRetryingCancels(sb)]);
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
          <input name="q" type="search" defaultValue={q ?? ""} aria-label="Buscar suscriptor" placeholder="Buscar nombre, correo, link…" enterKeyHint="search"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#C9C2E8] bg-white px-3 text-base outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 md:w-64 md:flex-none" />
          <button className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-sm font-bold text-white hover:bg-[#6D28D9]">
            <Search aria-hidden className="h-4 w-4" />Buscar
          </button>
        </form>
      }
    >
      <KpiGrid items={[
        { label: "Activos", value: num(counts("activa")), hint: "pagando ahora" },
        { label: "Ingreso mensual recurrente", value: cop(totals.mrr), hint: "estimado, antes de comisiones" },
        { label: "Completados", value: num(counts("completada")), hint: "pagaron todas sus cuotas" },
        { label: "Cancelados", value: num(counts("cancelada")), hint: "dejaron de pagar" },
      ]} />

      <FilterChips
        label="Filtrar por estado"
        items={STATES.map(([k, label]) => ({
          href: `/dashboard/suscriptores?${new URLSearchParams({ ...(k ? { estado: k } : {}), ...(needle ? { q: needle } : {}) })}`,
          label, active: filter === k,
        }))}
      />

      <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#D9D3F0]">
        <p className="p-4 font-bold">{num(shown.length)} suscriptor{shown.length === 1 ? "" : "es"}</p>
        <SubscribersTable subs={shown} linkTitles={titles}
          emptyText={subs.length === 0 ? "Aún no tienes suscriptores. Crea un link y compártelo." : "Sin resultados para este filtro."} />
      </section>
    </AppShell>
  );
}
