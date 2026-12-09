"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { recordPayoutAction, type PayoutFormState } from "@/app/admin/liquidaciones/actions";
import { AuthField } from "@/components/AuthField";

/** `attemptId` se genera al renderizar: dos envíos del mismo formulario son la misma liquidación. */
export function AdminPayoutForm({ merchantId, attemptId, availableCop, label }: { merchantId: string; attemptId: string; availableCop: number; label: string }) {
  const [state, action, pending] = useActionState<PayoutFormState, FormData>(recordPayoutAction, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="mt-3 space-y-3 border-t border-slate-100 pt-3">
      <input type="hidden" name="merchantId" value={merchantId} />
      <input type="hidden" name="attemptId" value={attemptId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <AuthField label={`Monto a transferir a ${label} (COP)`} name="amount" id={`amount-${merchantId}`} required inputMode="numeric"
          autoComplete="off" defaultValue={String(availableCop)} error={fe.amount} />
        <AuthField label="Referencia de la transferencia" name="reference" id={`reference-${merchantId}`} required maxLength={120}
          autoComplete="off" error={fe.reference} />
      </div>
      {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-100">{state.ok}</p>}
      <button disabled={pending} aria-busy={pending || undefined}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-6 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60 sm:w-auto">
        {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
        {pending ? "Registrando…" : "Marcar como transferido"}
      </button>
    </form>
  );
}
