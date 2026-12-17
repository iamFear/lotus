"use client";

import { useActionState } from "react";
import { CircleAlert, Loader2, ShieldCheck, CalendarX } from "lucide-react";
import { subscribeAction, type CheckoutState } from "@/app/p/[slug]/actions";
import { AuthField } from "@/components/AuthField";
import { CheckoutLegalNote } from "@/components/legal/CheckoutLegalNote";
import { cop } from "@/lib/format";

/**
 * Formulario del pagador. Pide solo nombre, correo y celular: Lotus no recibe datos de tarjeta. Con
 * el proveedor de prueba se ofrece simular el resultado del banco; con uno real ese bloque no existe.
 */
export function CheckoutForm({
  slug, amountCop, merchantName, sandbox, supportsSimulation,
}: { slug: string; amountCop: number; merchantName: string; sandbox: boolean; supportsSimulation: boolean }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(subscribeAction.bind(null, slug), {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="space-y-4">
      <AuthField label="Nombre completo" name="name" autoComplete="name" enterKeyHint="next" required defaultValue={state.values?.name} error={fe.name} />
      <AuthField label="Correo" name="email" type="email" autoComplete="email" inputMode="email" enterKeyHint="next"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required defaultValue={state.values?.email} error={fe.email}
        hint="Aquí te enviaremos la confirmación de tu primer pago." />
      <AuthField label="Celular (opcional)" name="phone" type="tel" autoComplete="tel" inputMode="tel" enterKeyHint="done" defaultValue={state.values?.phone} error={fe.phone}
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
            <fieldset className="mt-3">
              <legend className="text-xs font-semibold">Resultado de la simulación</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {[["aprobado", "Pago aprobado"], ["rechazado", "Pago rechazado"]].map(([value, label]) => (
                  <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-amber-300 bg-white px-3 text-sm font-semibold has-[:checked]:border-[#7C3AED] has-[:checked]:bg-[#F5F3FF] has-[:checked]:text-[#4C1D95] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#7C3AED]">
                    <input type="radio" name="simulate" value={value} defaultChecked={value === "aprobado"} className="size-5 accent-[#7C3AED]" /> {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      )}

      <CheckoutLegalNote merchantName={merchantName} gateway="mock" />

      <div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl py-1.5 text-sm">
          <input type="checkbox" name="terms" required aria-invalid={fe.terms ? true : undefined} aria-describedby={fe.terms ? "terms-msg" : undefined} className="mt-0.5 size-6 shrink-0 accent-[#7C3AED]" />
          <span>
            Acepto las condiciones de esta suscripción y autorizo el tratamiento de mis datos personales para gestionarla (Ley 1581 de 2012). Puedo cancelar cuando quiera.
          </span>
        </label>
        {fe.terms && (
          <p id="terms-msg" className="mt-1 flex items-start gap-1.5 text-sm text-red-700">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{fe.terms}</span>
          </p>
        )}
        <p className="mt-1 text-sm text-slate-700">Te enviaremos un correo de confirmación.</p>
      </div>

      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span>{state.error}</span>
        </p>
      )}

      <button disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-3 text-base font-bold tabular-nums text-white hover:bg-[#6D28D9] disabled:opacity-60">
        {pending && <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />}
        {pending ? "Procesando…" : `Suscribirme y pagar ${cop(amountCop)}`}
      </button>

      <ul className="space-y-1.5 text-sm text-slate-700">
        <li className="flex items-start gap-2"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-[#5B21B6]" /> Lotus no ve ni guarda los datos de tu tarjeta.</li>
        <li className="flex items-start gap-2"><CalendarX aria-hidden className="mt-0.5 size-4 shrink-0 text-[#5B21B6]" /> Puedes cancelar cuando quieras.</li>
      </ul>
    </form>
  );
}
