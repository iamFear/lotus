import Link from "next/link";
import { Inbox } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { SubscriberActions } from "./SubscriberActions";
import { cop, dayDate } from "@/lib/format";
import { providerManagesSchedule } from "@/lib/payments";
import type { SubscriptionRow } from "@/lib/links/queries";

/** Estado a mostrar: una cancelación pedida y no confirmada por la pasarela no se muestra como cancelada (B-21). */
const shownStatus = (s: SubscriptionRow) =>
  s.cancel_requested_at && (s.status === "activa" || s.status === "pendiente") ? "cancelando" : s.status;

/** Solo el proveedor de prueba permite «cobrar cuota»: si la pasarela lleva el calendario, el botón no existe (B-19). */
const canSimulate = (s: SubscriptionRow) => s.provider === "mock" && !providerManagesSchedule(s.provider);

export function SubscribersTable({
  subs, linkTitles, emptyText,
}: {
  subs: SubscriptionRow[];
  /** Si se pasa, se muestra la columna Link con su nombre. */
  linkTitles?: Record<string, string>;
  emptyText: string;
}) {
  if (subs.length === 0) {
    return (
      <div className="px-4 py-10 text-center">
        <Inbox aria-hidden className="mx-auto h-8 w-8 text-[#7C3AED]" />
        <p className="mx-auto mt-3 max-w-sm text-sm text-slate-700">{emptyText}</p>
      </div>
    );
  }
  return (
    <>
      {/* Móvil: tarjetas */}
      <ul className="divide-y divide-slate-100 md:hidden">
        {subs.map((s) => (
          <li key={s.id} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 break-words text-base font-bold">{s.payer_name}</p>
              <StatusBadge status={shownStatus(s)} />
            </div>
            <p className="truncate text-sm text-slate-700" title={`${s.payer_email}${s.payer_phone ? ` · ${s.payer_phone}` : ""}`}>
              {s.payer_email}{s.payer_phone ? ` · ${s.payer_phone}` : ""}
            </p>
            <p className="text-sm tabular-nums">
              <span className="font-semibold">Cuotas {s.charges_paid}/{s.installments ?? "∞"}</span>
              <span className="text-slate-700"> · <span className="whitespace-nowrap">{cop(Number(s.amount_cop))}</span> c/u</span>
            </p>
            {s.next_charge_at && s.status === "activa" && (
              <p className="text-sm text-slate-700">Próximo cobro <span className="font-semibold text-[#131022]">{dayDate(s.next_charge_at)}</span></p>
            )}
            {linkTitles && (
              <p className="truncate text-sm">
                <Link href={`/dashboard/links/${s.link_id}`} className="inline-flex min-h-11 items-center font-semibold text-[#5B21B6] underline-offset-2 hover:underline">
                  {linkTitles[s.link_id] ?? "Link"}
                </Link>
              </p>
            )}
            {(s.status === "activa" || s.status === "pendiente") && <SubscriberActions id={s.id} status={s.status} mock={canSimulate(s)} cancelling={shownStatus(s) === "cancelando"} />}
          </li>
        ))}
      </ul>

      {/* md+: tabla */}
      <div className="nice-scroll hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px] text-sm">
          <caption className="sr-only">Suscriptores</caption>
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
                <th scope="row" className="px-4 py-2.5 text-left font-normal">
                  <p className="font-semibold">{s.payer_name}</p>
                  <p className="break-all text-xs text-slate-600">{s.payer_email}{s.payer_phone ? ` · ${s.payer_phone}` : ""}</p>
                </th>
                {linkTitles && (
                  <td className="px-4 py-2.5">
                    <Link href={`/dashboard/links/${s.link_id}`} className="font-semibold text-[#5B21B6] hover:underline">{linkTitles[s.link_id] ?? "Link"}</Link>
                  </td>
                )}
                <td className="px-4 py-2.5"><StatusBadge status={shownStatus(s)} /></td>
                <td className="px-4 py-2.5 tabular-nums">
                  <p className="font-bold">{s.charges_paid}/{s.installments ?? "∞"}</p>
                  <p className="whitespace-nowrap text-xs text-slate-600">{cop(Number(s.amount_cop))} c/u</p>
                </td>
                <td className="px-4 py-2.5 text-slate-700">{s.next_charge_at && s.status === "activa" && !s.cancel_requested_at ? dayDate(s.next_charge_at) : "—"}</td>
                <td className="px-4 py-2.5 text-slate-700">{dayDate(s.started_at)}</td>
                <td className="px-4 py-2.5"><SubscriberActions id={s.id} status={s.status} mock={canSimulate(s)} cancelling={shownStatus(s) === "cancelando"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
