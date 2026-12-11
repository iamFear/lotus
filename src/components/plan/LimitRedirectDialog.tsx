"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { PlanId } from "@/lib/payments/billing";
import { PlanLimitDialog } from "./PlanLimitDialog";

function Inner({ planId }: { planId: PlanId }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const open = params.get("limite") === "links";

  // Quita ?limite= sin recargar ni añadir una entrada al historial, para que no reaparezca al refrescar.
  const close = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("limite");
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  };

  return <PlanLimitDialog open={open} onClose={close} planId={planId} context="reactivate" />;
}

/** Diálogo de límite tras duplicar/reanudar un link: lo abre la redirección ?limite=links. */
export function LimitRedirectDialog({ planId }: { planId: PlanId }) {
  return <Suspense fallback={null}><Inner planId={planId} /></Suspense>;
}
