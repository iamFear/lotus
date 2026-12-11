import Link from "next/link";
import { AlertTriangle, FlaskConical, OctagonAlert } from "lucide-react";
import { getPlan, type PlanId } from "@/lib/payments/billing";
import { PLAN_PAGE } from "@/lib/plan/limits";
import { usageMeters, type PlanUsage } from "@/lib/plan/usage";

const LINK_CLS = "font-bold underline underline-offset-2";

/**
 * Avisos de plan para el comercio: al 80 % y al 100 % de links o suscriptores, y el aviso de simulación del
 * administrador. `reason` viene de ?limite= cuando una acción de links fue bloqueada.
 */
export function PlanNotices({
  planId, usage, simulating = false, reason,
}: { planId: PlanId; usage: PlanUsage | null; simulating?: boolean; reason?: string }) {
  const meters = usage ? usageMeters(planId, usage).filter((m) => m.key !== "monthly") : [];
  const full = meters.filter((m) => m.level === "full");
  const warn = meters.filter((m) => m.level === "warn");
  const blocked = [
    full.some((m) => m.key === "links") ? "crear ni reactivar links" : null,
    full.some((m) => m.key === "subscribers") ? "recibir suscriptores nuevos" : null,
  ].filter(Boolean).join(" ni ");
  const names = (list: typeof meters) => list.map((m) => m.label.toLowerCase()).join(" y ");

  return (
    <>
      {simulating && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">
          <FlaskConical aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Estás simulando el plan {getPlan(planId).nombre}; solo tú lo ves.</span>
        </p>
      )}
      {reason === "links" && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100">
          <OctagonAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>No pudimos crear ni reactivar el link: llegaste al límite de links activos de tu plan. <Link href={PLAN_PAGE} className={LINK_CLS}>Ver mi plan</Link></span>
        </p>
      )}
      {reason === "error" && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100">
          No pudimos verificar los límites de tu plan. Inténtalo de nuevo en un momento.
        </p>
      )}
      {full.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100">
          <OctagonAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Llegaste al límite de {names(full)} de tu plan. No podrás {blocked}; tus cobros actuales siguen igual.{" "}
            <Link href={PLAN_PAGE} className={LINK_CLS}>Ver mi plan</Link>
          </span>
        </p>
      )}
      {warn.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Vas en el 80 % o más de {names(warn)} de tu plan. <Link href={PLAN_PAGE} className={LINK_CLS}>Ver mi plan</Link></span>
        </p>
      )}
    </>
  );
}
