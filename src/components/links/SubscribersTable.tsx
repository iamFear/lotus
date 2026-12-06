import Link from "next/link";
import { StatusBadge } from "./StatusBadge";
import { SubscriberActions } from "./SubscriberActions";
import { cop, dayDate } from "@/lib/format";
import type { SubscriptionRow } from "@/lib/links/queries";

export function SubscribersTable({
  subs, linkTitles, emptyText,
}: {
  subs: SubscriptionRow[];
  /** Si se pasa, se muestra la columna Link con su nombre. */
  linkTitles?: Record<string, string>;
  emptyText: string;
}) {
  return (
    <div className="nice-scroll overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs uppercase text-slate-700">
            <th scope="col" className="px-4 py-2">Suscriptor</th>
            {linkTitles && <th scope="col" className="px-4 py-2">Link</th>}
            <th scope="col" className="px-4 py-2">Estado</th>
            <th scope="col" className="px-4 py-2">Cuotas</th>
            <th scope="col" className="px-4 py-2">Próximo cobro</th>
            <th scope="col" className="px-4 py-2">Desde</th>
            <th scope="col" className="px-4 py-2 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {subs.map((s) => (
            <tr key={s.id} className="border-t border-slate-100 align-top">
              <td className="px-4 py-2.5">
                <p className="font-semibold">{s.payer_name}</p>
                <p className="break-all text-xs text-slate-600">{s.payer_email}{s.payer_phone ? ` · ${s.payer_phone}` : ""}</p>
              </td>
              {linkTitles && (
                <td className="px-4 py-2.5">
                  <Link href={`/dashboard/links/${s.link_id}`} className="font-semibold text-[#5B21B6] hover:underline">{linkTitles[s.link_id] ?? "Link"}</Link>
                </td>
              )}
              <td className="px-4 py-2.5"><StatusBadge status={s.status} /></td>
              <td className="px-4 py-2.5">
                <p className="font-bold">{s.charges_paid}/{s.installments ?? "∞"}</p>
                <p className="text-xs text-slate-600">{cop(Number(s.amount_cop))} c/u</p>
              </td>
              <td className="px-4 py-2.5 text-slate-700">{s.next_charge_at && s.status === "activa" ? dayDate(s.next_charge_at) : "—"}</td>
              <td className="px-4 py-2.5 text-slate-700">{dayDate(s.started_at)}</td>
              <td className="px-4 py-2.5"><SubscriberActions id={s.id} status={s.status} mock={s.provider === "mock"} /></td>
            </tr>
          ))}
          {subs.length === 0 && (
            <tr><td colSpan={linkTitles ? 7 : 6} className="px-4 py-10 text-center text-slate-600">{emptyText}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
