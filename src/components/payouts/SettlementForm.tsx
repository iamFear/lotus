"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { saveSettlementAction, type SettlementFormState } from "@/app/dashboard/ajustes/actions";
import { AuthField, AUTH_INPUT } from "@/components/AuthField";
import { ACCOUNT_TYPES, BANK_SUGGESTIONS, DOCUMENT_TYPES } from "@/lib/payouts/bank";

/**
 * Formulario de datos de liquidación. Nunca recibe el documento ni el número de cuenta guardados:
 * al editar hay que escribirlos de nuevo (no hay valor por defecto en esos dos campos).
 */
export function SettlementForm({ initial }: { initial?: { holderName: string; documentType: string; bankName: string; accountType: string } }) {
  const [state, action, pending] = useActionState<SettlementFormState, FormData>(saveSettlementAction, {});
  const v = state.values ?? initial ?? { holderName: "", documentType: "CC", bankName: "", accountType: "ahorros" };
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate autoComplete="off" className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5">
      <AuthField label="Titular de la cuenta" name="holderName" required maxLength={120} autoComplete="off"
        defaultValue={v.holderName} error={fe.holderName} hint="Como aparece en el banco." />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="documentType" className="block text-sm font-semibold">Tipo de documento</label>
          <select id="documentType" name="documentType" defaultValue={v.documentType} aria-invalid={fe.documentType ? true : undefined} className={AUTH_INPUT}>
            {DOCUMENT_TYPES.map((d) => <option key={d.id} value={d.id}>{d.id} · {d.label}</option>)}
          </select>
          {fe.documentType && <p className="mt-1 text-sm text-red-700">{fe.documentType}</p>}
        </div>
        <AuthField label="Número de documento" name="documentNumber" required maxLength={20} autoComplete="off"
          inputMode="text" error={fe.documentNumber} hint={initial ? "Por seguridad, escríbelo de nuevo." : undefined} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="bankName" className="block text-sm font-semibold">Banco o entidad</label>
          <input id="bankName" name="bankName" required maxLength={60} list="bank-list" autoComplete="off" defaultValue={v.bankName}
            aria-invalid={fe.bankName ? true : undefined} aria-describedby={fe.bankName ? "bankName-msg" : undefined} className={AUTH_INPUT} />
          <datalist id="bank-list">{BANK_SUGGESTIONS.map((b) => <option key={b} value={b} />)}</datalist>
          {fe.bankName && <p id="bankName-msg" className="mt-1 text-sm text-red-700">{fe.bankName}</p>}
        </div>
        <div>
          <label htmlFor="accountType" className="block text-sm font-semibold">Tipo de cuenta</label>
          <select id="accountType" name="accountType" defaultValue={v.accountType} aria-invalid={fe.accountType ? true : undefined} className={AUTH_INPUT}>
            {ACCOUNT_TYPES.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          {fe.accountType && <p className="mt-1 text-sm text-red-700">{fe.accountType}</p>}
        </div>
      </div>

      <AuthField label="Número de cuenta" name="accountNumber" required maxLength={26} inputMode="numeric" autoComplete="off"
        error={fe.accountNumber} hint={initial ? "Por seguridad, escríbelo de nuevo. Solo verás los últimos 4 dígitos." : "Solo dígitos. Después solo verás los últimos 4."} />

      {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-100">Datos guardados.</p>}

      <button disabled={pending} aria-busy={pending || undefined}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-8 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60 sm:w-auto">
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
        {pending ? "Guardando…" : initial ? "Actualizar datos" : "Guardar datos"}
      </button>
    </form>
  );
}
