import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { StatusBadge } from "@/components/links/StatusBadge";
import { loadByToken, retryCancelByToken } from "@/lib/checkout/manage";
import { buildSchedule, summarizeTerms } from "@/lib/links/model";
import { getPaymentProvider } from "@/lib/payments";
import { cop, dayDate, longDate } from "@/lib/format";
import { guardRate, RATE_LIMIT_MESSAGE } from "@/lib/security/guard";
import { isWellFormedToken } from "@/lib/payments/tokens";
import { cancelMySubscriptionAction } from "./actions";

// El token vive en la URL: nada de Referer hacia terceros ni indexación.
export const metadata: Metadata = {
  title: "Tu suscripción — Lotus",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function ManageSubscriptionPage({
  params, searchParams,
}: { params: Promise<{ token: string }>; searchParams: Promise<{ nueva?: string; limite?: string }> }) {
  const { token } = await params;
  const { nueva, limite } = await searchParams;
  // B-27 (b): por IP y por token, antes de consultar la base. Un token mal formado no cuenta (no toca la base).
  if (isWellFormedToken(token)) {
    const rate = await guardRate("manageView", { token });
    if (!rate.allowed) {
      return (
        <div className="min-h-dvh bg-[#ECE9F7] px-4 py-8">
          <div className="mx-auto max-w-2xl space-y-4">
            <Brand />
            <p role="alert" className="rounded-2xl bg-amber-50 p-4 font-semibold text-amber-900 ring-1 ring-amber-200">{RATE_LIMIT_MESSAGE}</p>
          </div>
        </div>
      );
    }
  }
  await retryCancelByToken(token); // B-21: reintenta una cancelación que el proveedor no había confirmado
  const sub = await loadByToken(token);
  if (!sub) notFound();
  const live = sub.status === "activa" || sub.status === "pendiente";
  const cancelling = live && sub.cancelRequestedAt !== null;

  const terms = summarizeTerms(sub);
  const schedule = buildSchedule(new Date(sub.startedAt), sub, sub.chargesPaid);
  const sandbox = getPaymentProvider().sandbox;

  return (
    <div className="min-h-dvh bg-[#ECE9F7] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Brand />

        {limite && (
          <p role="alert" className="rounded-2xl bg-amber-50 p-4 font-semibold text-amber-900 ring-1 ring-amber-200">{RATE_LIMIT_MESSAGE}</p>
        )}

        {nueva && sub.status === "activa" && (
          <div role="status" className="rounded-2xl bg-emerald-50 p-4 text-emerald-900 ring-1 ring-emerald-200">
            <p className="font-extrabold">¡Listo, {sub.payerName.split(" ")[0]}! Tu suscripción quedó activa.</p>
            <p className="mt-1 text-sm">Guarda esta página: desde aquí ves tus cuotas y puedes cancelar cuando quieras.</p>
          </div>
        )}
        {nueva && sub.status === "pendiente" && (
          <div role="status" className="rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
            <p className="font-extrabold">Estamos confirmando tu primer pago.</p>
            <p className="mt-1 text-sm">Tu suscripción quedó registrada. Guarda esta página: cuando el pago se confirme verás aquí tus cuotas.</p>
          </div>
        )}
        {cancelling && (
          <div role="status" className="rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
            <p className="font-extrabold">Cancelación en curso</p>
            <p className="mt-1 text-sm">Pediste cancelar y Mercado Pago todavía no lo confirma. Tu suscripción sigue vigente hasta entonces. Vuelve a abrir esta página en unos minutos: lo intentaremos de nuevo.</p>
          </div>
        )}
        {sandbox && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Suscripción de prueba: no se hizo ningún cobro real.</p>
        )}

        <section aria-label="Tu suscripción" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#5B21B6]">{sub.merchantName}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="break-words text-xl font-extrabold">{sub.linkTitle}</h1>
            <StatusBadge status={cancelling ? "cancelando" : sub.status} />
          </div>
          <p className="mt-3 text-3xl font-black tabular-nums">{cop(sub.amountCop)} <span className="text-base font-semibold text-slate-700">{terms.cadence}</span></p>
          <p className="mt-1 text-sm text-slate-700">
            {sub.chargesPaid} de {sub.installments ?? "∞"} cuotas pagadas
            {terms.totalCop !== null && <> · total {cop(terms.totalCop)}</>}
          </p>
          {sub.status === "activa" && !cancelling && sub.nextChargeAt && (
            <p className="mt-3 rounded-xl bg-[#F5F3FF] p-3 text-sm">Próximo cobro: <strong>{longDate(sub.nextChargeAt)}</strong></p>
          )}
          {sub.status === "completada" && <p className="mt-3 rounded-xl bg-[#F5F3FF] p-3 text-sm">Pagaste todas tus cuotas. No habrá más cobros.</p>}
          {sub.status === "cancelada" && sub.cancelledAt && (
            <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Cancelaste esta suscripción el {dayDate(sub.cancelledAt)}. No habrá más cobros.</p>
          )}
        </section>

        <section aria-label="Calendario de cuotas" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
          <h2 className="font-bold">Calendario de cuotas</h2>
          <ol className="mt-3 divide-y divide-slate-100 text-sm">
            {schedule.map((it) => {
              const cancelled = sub.status === "cancelada" && it.state !== "pagada";
              return (
                <li key={it.no} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 ${cancelled ? "text-slate-500 line-through" : ""}`}>
                  <span className="min-w-0">
                    <span className="block font-semibold">Cuota {it.no}</span>
                    <span className="block text-slate-700">{dayDate(it.dueAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{cop(sub.amountCop)}</span>
                    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold no-underline ${it.state === "pagada" ? "bg-emerald-50 text-emerald-800" : it.state === "proxima" && !cancelled ? "bg-[#F5F3FF] text-[#5B21B6]" : "bg-slate-100 text-slate-700"}`}>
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
          <section aria-label="Recibos" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
            <h2 className="font-bold">Pagos realizados</h2>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {sub.charges.map((c) => (
                <li key={c.installmentNo} className="flex items-center justify-between gap-3 py-3"><span>Cuota {c.installmentNo} · {dayDate(c.paidAt)}</span><span className="font-semibold tabular-nums">{cop(c.amountCop)}</span></li>
              ))}
            </ul>
          </section>
        )}

        {live && !cancelling && (
          <section aria-label="Cancelar" className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0] sm:p-6">
            <h2 className="font-bold">Cancelar suscripción</h2>
            <p className="mt-1 text-sm text-slate-700">Dejarás de pagar desde la próxima cuota. Lo ya pagado no se reembolsa automáticamente: escríbele a {sub.merchantName} si necesitas ayuda.</p>
            <details className="mt-3">
              <summary className="flex min-h-12 w-full cursor-pointer list-none items-center justify-center rounded-xl border border-red-200 px-4 text-sm sm:inline-flex sm:w-auto font-semibold text-red-700 hover:bg-red-50">Quiero cancelar</summary>
              <form action={cancelMySubscriptionAction.bind(null, token)} className="mt-3 rounded-xl bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-900">¿Seguro? Esta acción no se puede deshacer.</p>
                <button className="mt-3 min-h-12 w-full rounded-xl bg-red-600 px-5 text-sm font-bold text-white hover:bg-red-700 sm:w-auto">Sí, cancelar mi suscripción</button>
              </form>
            </details>
          </section>
        )}
        <LegalLinks className="justify-center" />
      </div>
    </div>
  );
}
