"use client";

import { useActionState } from "react";
import { cancelSubscriptionAction, simulateChargeAction, type ChargeActionState } from "@/app/dashboard/links/actions";

const BTN = "min-h-11 rounded-lg border px-3 text-xs font-semibold";

export function SubscriberActions({ id, status, mock }: { id: string; status: string; mock: boolean }) {
  const [state, action, pending] = useActionState<ChargeActionState, FormData>(simulateChargeAction, {});
  if (status !== "activa") return <span className="text-xs text-slate-600">—</span>;
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-1">
        {mock && (
          <form action={action} className="flex gap-1">
            <input type="hidden" name="id" value={id} />
            <button name="simulate" value="aprobado" disabled={pending} className={`${BTN} border-[#C9C2E8] text-[#5B21B6] hover:bg-[#F5F3FF] disabled:opacity-60`}
              title="Cobra la siguiente cuota con el proveedor de prueba">
              {pending ? "Cobrando…" : "Cobrar cuota (prueba)"}
            </button>
            <button name="simulate" value="rechazado" disabled={pending} className={`${BTN} border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-60`}
              title="Simula que el banco rechaza la siguiente cuota">
              Rechazar
            </button>
          </form>
        )}
        <form action={cancelSubscriptionAction}
          onSubmit={(e) => { if (!confirm("¿Cancelar esta suscripción? Dejará de cobrarse y no se puede reactivar.")) e.preventDefault(); }}>
          <input type="hidden" name="id" value={id} />
          <button className={`${BTN} border-red-200 text-red-700 hover:bg-red-50`}>Cancelar</button>
        </form>
      </div>
      {state.error && <p role="alert" className="max-w-56 text-right text-xs text-red-700">{state.error}</p>}
    </div>
  );
}
