import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/links/StatusBadge";
import { loadByToken } from "@/lib/checkout/manage";
import { buildSchedule, summarizeTerms } from "@/lib/links/model";
import { getPaymentProvider } from "@/lib/payments";
import { cop, dayDate, longDate } from "@/lib/format";
import { cancelMySubscriptionAction } from "./actions";

// El token vive en la URL: nada de Referer hacia terceros ni indexación.
export const metadata: Metadata = {
  title: "Tu suscripción — Lotus",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function ManageSubscriptionPage({
  params, searchParams,
}: { params: Promise<{ token: string }>; searchParams: Promise<{ nueva?: string }> }) {
  const { token } = await params;
  const { nueva } = await searchParams;
  const sub = await loadByToken(token);
  if (!sub) notFound();

  const terms = summarizeTerms(sub);
  const schedule = buildSchedule(new Date(sub.startedAt), sub, sub.chargesPaid);
  const sandbox = getPaymentProvider().sandbox;

  return (
    <div className="min-h-screen bg-[#ECE9F7] px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#7C3AED] font-black text-white">◈</div>
          <span className="font-extrabold">Lotus</span>
        </div>

        {nueva && sub.status === "activa" && (
          <div role="status" className="rounded-2xl bg-emerald-50 p-4 text-emerald-900 ring-1 ring-emerald-200">
            <p className="font-extrabold">¡Listo, {sub.payerName.split(" ")[0]}! Tu suscripción quedó activa.</p>
            <p className="mt-1 text-sm">Guarda esta página: desde aquí ves tus cuotas y puedes cancelar cuando quieras.</p>
          </div>
        )}
        {sandbox && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Suscripción de prueba: no se hizo ningún cobro real.</p>
        )}

        <section aria-label="Tu suscripción" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#5B21B6]">{sub.merchantName}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="break-words text-xl font-extrabold">{sub.linkTitle}</h1>
            <StatusBadge status={sub.status} />
          </div>
          <p className="mt-3 text-2xl font-black">{cop(sub.amountCop)} <span className="text-base font-semibold text-slate-700">{terms.cadence}</span></p>
          <p className="mt-1 text-sm text-slate-700">
            {sub.chargesPaid} de {sub.installments ?? "∞"} cuotas pagadas
            {terms.totalCop !== null && <> · total {cop(terms.totalCop)}</>}
          </p>
          {sub.status === "activa" && sub.nextChargeAt && (
            <p className="mt-3 rounded-xl bg-[#F5F3FF] p-3 text-sm">Próximo cobro: <strong>{longDate(sub.nextChargeAt)}</strong></p>
          )}
          {sub.status === "completada" && <p className="mt-3 rounded-xl bg-[#F5F3FF] p-3 text-sm">Pagaste todas tus cuotas. No habrá más cobros.</p>}
          {sub.status === "cancelada" && sub.cancelledAt && (
            <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Cancelaste esta suscripción el {dayDate(sub.cancelledAt)}. No habrá más cobros.</p>
          )}
        </section>

        <section aria-label="Calendario de cuotas" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
          <h2 className="font-bold">Calendario de cuotas</h2>
          <ol className="mt-3 divide-y divide-slate-100 text-sm">
            {schedule.map((it) => {
              const cancelled = sub.status === "cancelada" && it.state !== "pagada";
              return (
                <li key={it.no} className={`flex items-center justify-between gap-3 py-2 ${cancelled ? "text-slate-500 line-through" : ""}`}>
                  <span>Cuota {it.no} · {dayDate(it.dueAt)}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{cop(sub.amountCop)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold no-underline ${it.state === "pagada" ? "bg-emerald-50 text-emerald-800" : it.state === "proxima" && !cancelled ? "bg-[#F5F3FF] text-[#5B21B6]" : "bg-slate-100 text-slate-700"}`}>
                      {it.state === "pagada" ? "pagada" : cancelled ? "cancelada" : it.state === "proxima" ? "próxima" : "programada"}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
          {sub.installments === null && <p className="mt-2 text-xs text-slate-600">Se muestran las próximas cuotas; este cobro continúa hasta que lo canceles.</p>}
        </section>

        {sub.charges.length > 0 && (
          <section aria-label="Recibos" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
            <h2 className="font-bold">Pagos realizados</h2>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {sub.charges.map((c) => (
                <li key={c.installmentNo} className="flex justify-between py-2"><span>Cuota {c.installmentNo} · {dayDate(c.paidAt)}</span><span className="font-semibold">{cop(c.amountCop)}</span></li>
              ))}
            </ul>
          </section>
        )}

        {sub.status === "activa" && (
          <section aria-label="Cancelar" className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0]">
            <h2 className="font-bold">Cancelar suscripción</h2>
            <p className="mt-1 text-sm text-slate-700">Dejarás de pagar desde la próxima cuota. Lo ya pagado no se reembolsa automáticamente: escríbele a {sub.merchantName} si necesitas ayuda.</p>
            <details className="mt-3">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-xl border border-red-200 px-4 text-sm font-semibold text-red-700 hover:bg-red-50">Quiero cancelar</summary>
              <form action={cancelMySubscriptionAction.bind(null, token)} className="mt-3 rounded-xl bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-900">¿Seguro? Esta acción no se puede deshacer.</p>
                <button className="mt-3 min-h-11 rounded-xl bg-red-600 px-5 text-sm font-bold text-white hover:bg-red-700">Sí, cancelar mi suscripción</button>
              </form>
            </details>
          </section>
        )}
      </div>
    </div>
  );
}
