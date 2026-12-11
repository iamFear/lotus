"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { createLinkAction, type LinkFormState } from "@/app/dashboard/links/actions";
import { AuthField } from "@/components/AuthField";
import { CheckoutSummary } from "./CheckoutSummary";
import {
  AMOUNT_MAX, AMOUNT_MIN, DESCRIPTION_MAX, FREQUENCIES, FREQUENCY_KEYS, INSTALLMENTS_MAX, TITLE_MAX,
  isFrequency, monthlyEquivalent, parseCop, summarizeTerms, type Frequency,
} from "@/lib/links/model";
import { ACTIVE_BILLING_MODEL, BETA_EFFECTIVE_PLAN, chargeBreakdown, releaseTermForPlan } from "@/lib/payments/billing";
import { MP_PERCENT_RATE, MP_PERCENT_SCALE, RELEASE_TERMS } from "@/lib/payments/fees";
import { cop } from "@/lib/format";
import { PlanLimitDialog } from "@/components/plan/PlanLimitDialog";
import type { PlanId } from "@/lib/payments/billing";

const PRESET_CHARGES = [3, 6, 12, 24];
const FIELD = "mt-1 w-full min-h-12 rounded-xl border border-[#C9C2E8] bg-white px-3 py-2.5 text-base outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 aria-[invalid=true]:border-red-400";
const dots = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function LinkForm({ merchantName, planId }: { merchantName: string; planId: PlanId }) {
  const [state, action, pending] = useActionState<LinkFormState, FormData>(createLinkAction, {});
  // Cada envío bloqueado devuelve un estado nuevo: el diálogo se abre de nuevo aunque se haya cerrado antes.
  const [dismissed, setDismissed] = useState<LinkFormState | null>(null);
  const limitOpen = Boolean(state.planHref) && dismissed !== state;
  const v = state.values ?? {};
  const [title, setTitle] = useState(v.title ?? "");
  const [description, setDescription] = useState(v.description ?? "");
  const [amount, setAmount] = useState(v.amount ?? "");
  const [frequency, setFrequency] = useState<Frequency>(isFrequency(v.frequency) ? v.frequency : "mensual");
  const [fixed, setFixed] = useState(v.duration !== "open");
  const [installments, setInstallments] = useState(v.installments ?? "6");

  const amountCop = parseCop(amount);
  const n = /^\d+$/.test(installments) ? Number(installments) : NaN;
  const validAmount = amountCop !== null && amountCop >= AMOUNT_MIN && amountCop <= AMOUNT_MAX;
  const validInstallments = !fixed || (Number.isInteger(n) && n >= 1 && n <= INSTALLMENTS_MAX);
  const preview = {
    title: title.trim(), description: description.trim() || null,
    amountCop: validAmount ? amountCop : 0, frequency,
    installments: fixed ? (validInstallments ? n : 6) : null,
    merchantName,
  };
  const terms = summarizeTerms(preview);
  const breakdown = validAmount ? chargeBreakdown(amountCop) : null;
  const termInfo = RELEASE_TERMS.find((x) => x.id === releaseTermForPlan(BETA_EFFECTIVE_PLAN)) ?? RELEASE_TERMS[0];
  const percentLabel = ((MP_PERCENT_RATE * 100) / MP_PERCENT_SCALE).toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const gatewayFee = breakdown?.gatewayFeeCop ?? 0;
  const lotusFee = breakdown?.lotusFeeCop ?? 0;
  const net = breakdown?.netCop ?? 0;
  const fe = state.fieldErrors ?? {};

  return (
    <div className="grid gap-4 lg:grid-cols-5 lg:gap-5">
      <PlanLimitDialog open={limitOpen} onClose={() => setDismissed(state)} planId={planId} context="create" />
      <form id="link-form" action={action} noValidate className="space-y-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5 lg:col-span-3">
        <AuthField label="¿Qué estás cobrando?" name="title" required maxLength={TITLE_MAX} value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="Plan mensual de asesoría" error={fe.title} />

        <div>
          <label htmlFor="description" className="block text-sm font-semibold">Descripción <span className="font-normal text-slate-600">(opcional)</span></label>
          <textarea id="description" name="description" rows={3} maxLength={DESCRIPTION_MAX} value={description}
            onChange={(e) => setDescription(e.target.value)} aria-invalid={fe.description ? true : undefined}
            placeholder="Qué incluye, cómo se entrega, a quién escribir…" className={FIELD} />
          {fe.description && <p className="mt-1 text-xs text-red-700">{fe.description}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="amount" className="block text-sm font-semibold">Valor de cada cuota (COP)</label>
            <div className="relative mt-1">
              <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base font-semibold text-slate-700">$</span>
              <input id="amount" name="amount" required inputMode="numeric" autoComplete="off" enterKeyHint="next"
                value={amount} onChange={(e) => setAmount(e.target.value)}
                onBlur={() => { const n0 = parseCop(amount); if (n0 !== null) setAmount(dots(n0)); }}
                placeholder="50.000" aria-invalid={fe.amount ? true : undefined}
                aria-describedby="amount-msg" className={`${FIELD} mt-0 pl-7 tabular-nums`} />
            </div>
            <p id="amount-msg" className={`mt-1 text-xs ${fe.amount ? "text-red-700" : "text-slate-600"}`}>
              {fe.amount ?? `Entre ${cop(AMOUNT_MIN)} y ${cop(AMOUNT_MAX)}, sin decimales.`}
            </p>
          </div>
          <div>
            <label htmlFor="frequency" className="block text-sm font-semibold">Frecuencia</label>
            <select id="frequency" name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}
              aria-invalid={fe.frequency ? true : undefined} className={FIELD}>
              {FREQUENCY_KEYS.map((k) => <option key={k} value={k}>{FREQUENCIES[k].label} · {FREQUENCIES[k].every}</option>)}
            </select>
            {fe.frequency && <p className="mt-1 text-xs text-red-700">{fe.frequency}</p>}
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Duración</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {([
              [true, "fixed", "Número de cobros definido", "Ej.: 6 cobros mensuales"],
              [false, "open", "Hasta que el cliente cancele", "Se renueva sin fecha final"],
            ] as const).map(([isFixed, val, title, sub]) => (
              <label key={val} className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#7C3AED]/40 ${fixed === isFixed ? "border-[#7C3AED] bg-[#F5F3FF]" : "border-[#C9C2E8] bg-white"}`}>
                <input type="radio" name="duration" value={val} checked={fixed === isFixed} onChange={() => setFixed(isFixed)} className="h-5 w-5 shrink-0 accent-[#7C3AED]" />
                <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-slate-600">{sub}</span></span>
              </label>
            ))}
          </div>
          {fixed && (
            <div className="mt-3">
              <AuthField label="Número de cobros" name="installments" inputMode="numeric" autoComplete="off" enterKeyHint="done" value={installments}
                onChange={(e) => setInstallments(e.target.value)} error={fe.installments} className={`${FIELD} sm:w-40`} />
              <div className="mt-2 grid grid-cols-4 gap-2 sm:flex" role="group" aria-label="Atajos de número de cobros">
                {PRESET_CHARGES.map((p) => (
                  <button key={p} type="button" onClick={() => setInstallments(String(p))} aria-label={`${p} cobros`} aria-pressed={Number(installments) === p}
                    className={`min-h-11 rounded-lg px-3 text-sm font-semibold tabular-nums ring-1 ${Number(installments) === p ? "bg-[#7C3AED] text-white ring-[#7C3AED]" : "text-[#5B21B6] ring-[#C9C2E8] hover:bg-[#F5F3FF]"}`}>
                    {p}<span aria-hidden className="hidden sm:inline"> cobros</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </fieldset>

        {state.error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
            {state.error}
            {state.planHref && <> <Link href={state.planHref} className="font-bold underline underline-offset-2">Ver mi plan</Link></>}
          </p>
        )}

        <button disabled={pending} className="hidden min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-8 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60 lg:inline-flex">
          {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
          {pending ? "Creando…" : "Crear link"}
        </button>
        <p className="text-xs text-slate-600">Después de crearlo podrás cambiar el nombre y la descripción. El valor, la frecuencia y el número de cobros quedan fijos porque tus clientes los aceptan al suscribirse; para cambiarlos, duplica el link.</p>
      </form>

      <div className="space-y-4 lg:col-span-2">
        <section aria-label="Vista previa del checkout" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5">
          <p className="mb-3 inline-block rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-bold text-[#5B21B6]">Vista previa · así lo verá tu cliente</p>
          <CheckoutSummary link={preview} />
        </section>
        <section aria-label="Cuánto recibes" className="rounded-2xl bg-white p-4 shadow-sm sm:p-5 ring-1 ring-[#D9D3F0]">
          <h2 className="font-bold">Lo que recibes (estimado)</h2>
          <p className="mt-1 text-sm text-slate-700">
            {termInfo.days === 0 ? "Retiras el mismo día." : `Retiras a ${termInfo.days} días.`}
          </p>
          {validAmount ? (
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-700">Cobro al cliente</dt><dd className="whitespace-nowrap font-semibold">{cop(amountCop)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-700">Comisión estimada de Mercado Pago (con IVA)</dt><dd className="whitespace-nowrap font-semibold">− {cop(gatewayFee)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-700">{lotusFee > 0 ? "Comisión de Lotus" : "Lotus"}</dt><dd className="whitespace-nowrap font-semibold">{lotusFee > 0 ? `− ${cop(lotusFee)}` : ACTIVE_BILLING_MODEL === "plan" ? "$0 · gratis en la beta" : `− ${cop(lotusFee)}`}</dd></div>
              <div className="flex justify-between border-t border-slate-100 pt-1.5"><dt className="font-bold">Recibes por cuota</dt><dd className="whitespace-nowrap font-extrabold text-[#5B21B6]">{cop(net)}</dd></div>
              {fixed && validInstallments && (
                <div className="flex justify-between"><dt className="text-slate-700">Total que recibirás ({n} cuotas)</dt><dd className="whitespace-nowrap font-semibold">{cop(net * n)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-slate-700">Equivalente mensual</dt><dd className="whitespace-nowrap font-semibold">{cop(monthlyEquivalent({ amountCop: net, frequency }))}</dd></div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-slate-700">Escribe el valor de la cuota para ver cuánto te llega.</p>
          )}
          <p className="mt-3 text-xs text-slate-600">
            Estimado con la tarifa de Mercado Pago ({percentLabel} % + $800 + IVA), igual en todos los planes. El plazo de retiro solo dice cuándo puedes retirar; en el plan Gratis es a 14 días. Las retenciones dependen de tu régimen; la cifra real llega con cada cobro. Duración total: {terms.durationLabel.toLowerCase()}.
          </p>
        </section>
      </div>

      {/* Resumen fijo en móvil/tablet: queda sobre la barra de navegación inferior de AppShell. */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 col-span-full flex items-center gap-3 rounded-2xl bg-white p-3 shadow-lg ring-1 ring-[#C9C2E8] md:bottom-4 lg:hidden">
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="text-xs text-slate-700">Recibes por cuota</p>
          <p className="whitespace-nowrap text-lg font-extrabold tabular-nums text-[#5B21B6]">{validAmount ? cop(net) : "—"}</p>
        </div>
        <button type="submit" form="link-form" disabled={pending} aria-busy={pending || undefined}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-6 text-base font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
          {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
          {pending ? "Creando…" : "Crear link"}
        </button>
      </div>
    </div>
  );
}
