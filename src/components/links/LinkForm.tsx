"use client";

import { useActionState, useState } from "react";
import { createLinkAction, type LinkFormState } from "@/app/dashboard/links/actions";
import { AuthField } from "@/components/AuthField";
import { CheckoutSummary } from "./CheckoutSummary";
import {
  AMOUNT_MAX, AMOUNT_MIN, DESCRIPTION_MAX, FREQUENCIES, FREQUENCY_KEYS, INSTALLMENTS_MAX, TITLE_MAX,
  isFrequency, monthlyEquivalent, parseCop, summarizeTerms, type Frequency,
} from "@/lib/links/model";
import { LOTUS_FEE, lotusFee } from "@/lib/payments/fees";
import { cop } from "@/lib/format";

const PRESET_CHARGES = [3, 6, 12, 24];
const FIELD = "mt-1 w-full rounded-xl border border-[#C9C2E8] bg-white px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 aria-[invalid=true]:border-red-400";

export function LinkForm({ merchantName }: { merchantName: string }) {
  const [state, action, pending] = useActionState<LinkFormState, FormData>(createLinkAction, {});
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
  const fee = validAmount ? lotusFee(amountCop) : 0;
  const net = validAmount ? amountCop - fee : 0;
  const fe = state.fieldErrors ?? {};

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <form action={action} noValidate className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#D9D3F0] lg:col-span-3">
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
          <AuthField label="Valor de cada cuota (COP)" name="amount" required inputMode="numeric" autoComplete="off"
            value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50.000" error={fe.amount}
            hint={`Entre ${cop(AMOUNT_MIN)} y ${cop(AMOUNT_MAX)}, sin decimales.`} />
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
            <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${fixed ? "border-[#7C3AED] bg-[#F5F3FF]" : "border-[#C9C2E8]"}`}>
              <input type="radio" name="duration" value="fixed" checked={fixed} onChange={() => setFixed(true)} className="accent-[#7C3AED]" />
              Número de cobros definido
            </label>
            <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${!fixed ? "border-[#7C3AED] bg-[#F5F3FF]" : "border-[#C9C2E8]"}`}>
              <input type="radio" name="duration" value="open" checked={!fixed} onChange={() => setFixed(false)} className="accent-[#7C3AED]" />
              Hasta que el cliente cancele
            </label>
          </div>
          {fixed && (
            <div className="mt-3">
              <AuthField label="Número de cobros" name="installments" inputMode="numeric" autoComplete="off" value={installments}
                onChange={(e) => setInstallments(e.target.value)} error={fe.installments} className="mt-1 w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 aria-[invalid=true]:border-red-400 sm:w-40" />
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Atajos de número de cobros">
                {PRESET_CHARGES.map((p) => (
                  <button key={p} type="button" onClick={() => setInstallments(String(p))}
                    className={`min-h-11 rounded-lg px-3 text-sm font-semibold ring-1 ${Number(installments) === p ? "bg-[#7C3AED] text-white ring-[#7C3AED]" : "text-[#5B21B6] ring-[#C9C2E8] hover:bg-[#F5F3FF]"}`}>
                    {p} cobros
                  </button>
                ))}
              </div>
            </div>
          )}
        </fieldset>

        {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{state.error}</p>}

        <button disabled={pending} className="min-h-11 w-full rounded-xl bg-[#7C3AED] py-3 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60 sm:w-auto sm:px-8">
          {pending ? "Creando…" : "Crear link"}
        </button>
        <p className="text-xs text-slate-600">Después de crearlo podrás cambiar el nombre y la descripción. El valor, la frecuencia y el número de cobros quedan fijos porque tus clientes los aceptan al suscribirse; para cambiarlos, duplica el link.</p>
      </form>

      <div className="space-y-4 lg:col-span-2">
        <section aria-label="Vista previa del checkout" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#D9D3F0]">
          <p className="mb-3 inline-block rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-bold text-[#5B21B6]">Vista previa · así lo verá tu cliente</p>
          <CheckoutSummary link={preview} />
        </section>
        <section aria-label="Cuánto recibes" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#D9D3F0]">
          <h2 className="font-bold">Lo que recibes (estimado)</h2>
          {validAmount ? (
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-700">Cobro al cliente</dt><dd className="whitespace-nowrap font-semibold">{cop(amountCop)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-700">Comisión Lotus (todo incluido)</dt><dd className="whitespace-nowrap font-semibold">− {cop(fee)}</dd></div>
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
            Tarifa propuesta: {(LOTUS_FEE.percentBps / 100).toLocaleString("es-CO")} % + {cop(LOTUS_FEE.fixedCop)} por cuota aprobada, pendiente de confirmar. Duración total: {terms.durationLabel.toLowerCase()}.
          </p>
        </section>
      </div>
    </div>
  );
}
