"use client";

import { useActionState } from "react";
import { subscribeAction, type CheckoutState } from "@/app/p/[slug]/actions";
import { AuthField } from "@/components/AuthField";
import { cop } from "@/lib/format";

/**
 * Formulario del pagador. Pide solo nombre, correo y celular: Lotus no recibe datos de tarjeta. Con
 * el proveedor de prueba se ofrece simular el resultado del banco; con uno real ese bloque no existe.
 */
export function CheckoutForm({
  slug, amountCop, sandbox, supportsSimulation,
}: { slug: string; amountCop: number; sandbox: boolean; supportsSimulation: boolean }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(subscribeAction.bind(null, slug), {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="space-y-4">
      <AuthField label="Nombre completo" name="name" autoComplete="name" required defaultValue={state.values?.name} error={fe.name} />
      <AuthField label="Correo" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} error={fe.email}
        hint="Aquí te enviaremos el recibo de cada cuota." />
      <AuthField label="Celular (opcional)" name="phone" type="tel" autoComplete="tel" inputMode="tel" defaultValue={state.values?.phone} error={fe.phone}
        placeholder="300 123 4567" />

      {/* Honeypot: invisible para personas; un bot que lo llene es rechazado en el servidor. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>No llenar este campo<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      {sandbox && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-bold">Checkout de prueba</p>
          <p className="mt-0.5">No se hace ningún cobro real y no necesitas tarjeta. Esta suscripción es solo para probar Lotus.</p>
          {supportsSimulation && (
            <fieldset className="mt-2">
              <legend className="text-xs font-semibold">Resultado de la simulación</legend>
              <div className="mt-1 flex gap-4">
                <label className="flex min-h-11 items-center gap-2"><input type="radio" name="simulate" value="aprobado" defaultChecked className="accent-[#7C3AED]" /> Pago aprobado</label>
                <label className="flex min-h-11 items-center gap-2"><input type="radio" name="simulate" value="rechazado" className="accent-[#7C3AED]" /> Pago rechazado</label>
              </div>
            </fieldset>
          )}
        </div>
      )}

      <div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="terms" required aria-invalid={fe.terms ? true : undefined} className="mt-1 h-5 w-5 shrink-0 accent-[#7C3AED]" />
          <span>
            Acepto las condiciones de esta suscripción y autorizo el tratamiento de mis datos personales para gestionarla (Ley 1581 de 2012). Puedo cancelar cuando quiera.
          </span>
        </label>
        {fe.terms && <p className="mt-1 text-xs text-red-700">{fe.terms}</p>}
      </div>

      {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{state.error}</p>}

      <button disabled={pending} className="min-h-12 w-full rounded-xl bg-[#7C3AED] py-3 text-base font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
        {pending ? "Procesando…" : `Suscribirme y pagar ${cop(amountCop)}`}
      </button>
    </form>
  );
}
