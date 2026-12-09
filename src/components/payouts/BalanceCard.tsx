import { cop } from "@/lib/format";
import { releaseLine } from "@/lib/payouts/plan";
import type { BalanceView } from "@/lib/payouts/server";

/** Saldo del comercio (B-16): por liquidar, disponible y en camino, con el desglose que lo explica. */
export function BalanceCard({ balance, releaseDays }: { balance: BalanceView; releaseDays: number }) {
  const rows: [string, string, boolean?][] = [
    ["Cobrado (cuotas aprobadas)", cop(balance.approved_charges_cop)],
    ["Comisión de la pasarela y de Lotus", `− ${cop(balance.fees_cop)}`],
    ["Retenciones (fuente e ICA)", `− ${cop(balance.withholding_cop)}`],
    ["Ya liquidado", `− ${cop(balance.paid_out_cop)}`],
  ];
  return (
    <section aria-label="Tu saldo" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5">
      <h2 className="font-bold">Tu saldo</h2>
      <p className="mt-1 text-sm text-slate-700">{releaseLine(releaseDays)}</p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-3">
        {([["Por liquidar", balance.total_cop, "Lo que Lotus te debe en total."], ["Disponible", balance.available_cop, "Ya puedes retirarlo."], ["En camino", balance.in_transit_cop, "Aún no cumple el plazo de retiro."]] as const).map(([k, v, hint]) => (
          <div key={k} className="rounded-xl bg-[#F5F3FF] px-3 py-3">
            <dt className="text-xs font-semibold text-slate-700">{k}</dt>
            <dd className="whitespace-nowrap text-xl font-extrabold tabular-nums text-[#4C1D95]">{cop(v)}</dd>
            <p className="mt-0.5 text-xs text-slate-600">{hint}</p>
          </div>
        ))}
      </dl>
      <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3"><dt className="text-slate-700">{k}</dt><dd className="whitespace-nowrap font-semibold tabular-nums">{v}</dd></div>
        ))}
        <div className="flex justify-between gap-3 border-t border-slate-100 pt-1.5">
          <dt className="font-bold">Por liquidar</dt><dd className="whitespace-nowrap font-extrabold tabular-nums text-[#5B21B6]">{cop(balance.total_cop)}</dd>
        </div>
      </dl>
    </section>
  );
}
