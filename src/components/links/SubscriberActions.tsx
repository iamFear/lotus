"use client";

import { useActionState, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import { cancelSubscriptionAction, simulateChargeAction, type ChargeActionState } from "@/app/dashboard/links/actions";

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-60";

function ConfirmCancelButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60"
    >
      {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
      {pending ? "Cancelando…" : "Sí, cancelar suscripción"}
    </button>
  );
}

export function SubscriberActions({
  id, status, mock, cancelling = false,
}: { id: string; status: string; mock: boolean; cancelling?: boolean }) {
  const [state, action, pending] = useActionState<ChargeActionState, FormData>(simulateChargeAction, {});
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  if (status !== "activa" && status !== "pendiente") return <span className="text-xs text-slate-600">—</span>;
  return (
    <div className="flex w-full flex-col gap-2 md:items-end">
      {mock && status === "activa" && !cancelling && (
        <form action={action} className="grid grid-cols-[1fr_auto] gap-2">
          <input type="hidden" name="id" value={id} />
          <button name="simulate" value="aprobado" disabled={pending} aria-busy={pending || undefined}
            className={`${BTN} border-[#C9C2E8] text-[#5B21B6] hover:bg-[#F5F3FF]`}
            title="Cobra la siguiente cuota con el proveedor de prueba">
            {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
            {pending ? "Cobrando…" : "Cobrar cuota (prueba)"}
          </button>
          <button name="simulate" value="rechazado" disabled={pending}
            className={`${BTN} border-slate-300 text-slate-800 hover:bg-slate-50`}
            title="Simula que el banco rechaza la siguiente cuota">
            Rechazar
          </button>
        </form>
      )}
      <button type="button" onClick={() => dialog.current?.showModal()}
        className={`${BTN} w-full border-red-200 text-red-700 hover:bg-red-50 md:w-auto`}>
        {cancelling ? "Reintentar cancelación" : "Cancelar suscripción"}
      </button>
      {cancelling && <p className="text-xs text-amber-900 md:max-w-56 md:text-right">Cancelación en curso: la pasarela aún no la confirma.</p>}
      {state.error && <p role="alert" className="text-xs text-red-700 md:max-w-56 md:text-right">{state.error}</p>}

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl p-5 text-[#131022] shadow-xl backdrop:bg-black/50"
      >
        <h2 id={titleId} className="text-base font-extrabold">¿Cancelar esta suscripción?</h2>
        <p className="mt-2 text-sm text-slate-700">Dejará de cobrarse y no se puede reactivar. Tu cliente tendría que suscribirse de nuevo.</p>
        <form action={cancelSubscriptionAction} className="mt-4 space-y-2">
          <input type="hidden" name="id" value={id} />
          <ConfirmCancelButton />
          <button type="button" onClick={() => dialog.current?.close()}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]">
            No, mantenerla
          </button>
        </form>
      </dialog>
    </div>
  );
}
