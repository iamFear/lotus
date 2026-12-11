"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { OctagonAlert } from "lucide-react";
import type { PlanId } from "@/lib/payments/billing";
import { PLAN_PAGE } from "@/lib/plan/limits";
import { limitDialogTitle, limitExplanation, upgradeCards, type LimitDialogContext } from "@/lib/plan/limitDialog";

const BTN = "inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-bold";

/**
 * Alerta modal cuando el plan del comercio no deja crear o reactivar un link (B-23). Solo el panel del comercio:
 * nunca se muestra a un pagador. Usa <dialog> nativo: showModal atrapa el foco, Escape cierra y el foco vuelve
 * al elemento que lo tenía antes de abrirse.
 */
export function PlanLimitDialog({
  open, onClose, planId, context = "create",
}: { open: boolean; onClose: () => void; planId: PlanId; context?: LimitDialogContext }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const cards = upgradeCards(planId);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700"><OctagonAlert className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-extrabold">{limitDialogTitle(context)}</h2>
            <p id={descId} className="mt-1 text-sm text-slate-700">
              {limitExplanation(planId)} Pausa o archiva uno{cards.length > 0 ? " o pasa a un plan con más espacio." : "."}
            </p>
          </div>
        </div>

        {cards.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {cards.map((c) => (
              <li key={c.id} className="rounded-xl bg-[#F5F3FF] p-3 ring-1 ring-[#C9C2E8]">
                <p className="font-extrabold text-[#4C1D95]">{c.nombre}</p>
                <p className="text-sm font-semibold tabular-nums text-[#5B21B6]">{c.priceLabel}</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-800">
                  {c.perks.map((perk) => <li key={perk}>{perk}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-[#F5F3FF] p-3 text-sm text-slate-800">Revisa en tu plan qué incluye y cómo ampliarlo.</p>
        )}

        <p className="text-xs text-slate-600">En la beta no se cobra; puedes dejarnos tu interés en la página del plan.</p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={`${BTN} border border-[#C9C2E8] text-[#5B21B6] hover:bg-[#F5F3FF]`}>Entendido</button>
          <Link href={PLAN_PAGE} autoFocus className={`${BTN} bg-[#7C3AED] text-white hover:bg-[#6D28D9]`}>
            {cards.length > 0 ? "Ver planes" : "Ver mi plan"}
          </Link>
        </div>
      </div>
      <button type="button" onClick={onClose} className="sr-only focus:not-sr-only focus:absolute focus:right-3 focus:top-3 focus:min-h-11 focus:rounded-lg focus:bg-white focus:px-3 focus:text-sm focus:font-semibold focus:ring-1 focus:ring-[#C9C2E8]">Cerrar</button>
    </dialog>
  );
}
