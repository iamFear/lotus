import { CalendarClock, FlaskConical } from "lucide-react";
import { AppShell } from "@/components/dashboard/AppShell";
import { PlanNotices } from "@/components/plan/PlanNotices";
import { UsageMeter } from "@/components/plan/UsageMeter";
import { requireMerchant } from "@/lib/links/server";
import { BETA_FREE, LOTUS_PLANS, getPlan, realPlanId, type LotusPlan, type PlanId } from "@/lib/payments/billing";
import { releaseDaysForPlan, releaseLine } from "@/lib/payouts/plan";
import { loadPlanContext } from "@/lib/plan/server";
import { monthlyNotice, planForUsage, usageMeters } from "@/lib/plan/usage";
import { cop, num } from "@/lib/format";
import { expressPlanInterestAction, simulatePlanAction } from "./actions";

export const metadata = { title: "Mi plan — Lotus" };

const SUPPORT: Record<LotusPlan["support"], string> = {
  correo: "Soporte por correo", whatsapp: "Soporte por WhatsApp", whatsapp_prioritario: "Soporte prioritario por WhatsApp", dedicado: "Soporte dedicado",
};
const CARD = "rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5";
const SOON = <span className="ml-1.5 inline-block rounded-full bg-[#F5F3FF] px-2 py-0.5 align-middle text-xs font-bold text-[#5B21B6]">Próximamente</span>;
const limitText = (v: number | null, one: string, many: string, fmt: (n: number) => string = num) =>
  v === null ? `${many} ilimitados` : v === 1 ? `1 ${one}` : `Hasta ${fmt(v)} ${many}`;
const lotusFeeText = (p: LotusPlan) =>
  p.lotusFeeBps > 0
    ? `Comisión de Lotus: ${(p.lotusFeeBps / 100).toLocaleString("es-CO")} % por cobro`
    : "Sin comisión de Lotus";

/** Funciones del plan que todavía no existen en el producto: se listan con «Próximamente». */
function soonFeatures(p: LotusPlan): string[] {
  return [
    p.customBranding && "Marca propia en el checkout",
    p.csvExport && "Exportar a CSV",
    p.emailReminders && "Recordatorios por correo",
    p.teamSeats !== null && p.teamSeats > 1 && `Varios usuarios (${p.teamSeats})`,
    p.multiBrand && "Varias sedes o marcas",
  ].filter((x): x is string => !!x);
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ interes?: string; simular?: string }> }) {
  const { business, sb, userId } = await requireMerchant();
  const { interes, simular } = await searchParams;
  const [{ plan, usage }, interestRes] = await Promise.all([
    loadPlanContext(sb, userId),
    sb.from("plan_interest").select("plan"),
  ]);
  const interested = new Set<string>(((interestRes.data ?? []) as { plan: string }[]).map((r) => r.plan));
  const current = getPlan(plan.planId);
  // La comisión de Lotus sale del plan REAL, no del simulado (la simulación solo prueba límites).
  const realPlan = getPlan(realPlanId());
  const meters = usage ? usageMeters(plan.planId, usage) : [];
  const suggested: PlanId | null = usage ? planForUsage(usage) : null;
  const monthly = usage ? monthlyNotice(plan.planId, usage.monthCollectedCop) : "none";
  const shown = LOTUS_PLANS.filter((p) => p.id !== "a_medida");

  return (
    <AppShell business={business} active="plan" title="Mi plan" subtitle="Tu plan, cuánto llevas usado este mes y qué incluye cada plan.">
      {BETA_FREE && (
        <p role="status" className="rounded-xl bg-[#F5F3FF] p-3 text-sm font-semibold text-[#4C1D95] ring-1 ring-[#C9C2E8]">
          Beta: todo es gratis; no se cobra nada.
        </p>
      )}
      <PlanNotices planId={plan.planId} usage={null} simulating={plan.simulating} />

      <section aria-labelledby="plan-actual" className={CARD}>
        <h2 id="plan-actual" className="text-sm font-semibold text-slate-700">Tu plan ahora</h2>
        <p className="mt-1 text-2xl font-extrabold">{current.nombre}{BETA_FREE && !plan.simulating ? <span className="ml-2 text-sm font-semibold text-slate-700">(durante la beta)</span> : null}</p>
        <p className="mt-1 text-sm text-slate-700">{releaseLine(releaseDaysForPlan(plan.planId))}</p>
        <p className="mt-1 text-sm text-slate-700">{lotusFeeText(realPlan)}{plan.simulating ? " (la simulación no cambia la comisión real)" : ""}</p>
        {suggested && suggested !== plan.planId && (
          <p className="mt-2 text-sm font-semibold text-[#4C1D95]">Con tu uso te correspondería: {getPlan(suggested).nombre}</p>
        )}
      </section>

      <section aria-labelledby="uso-mes" className="space-y-3">
        <h2 id="uso-mes" className="font-bold">Tu uso</h2>
        {usage ? (
          <>
            <ul className="grid gap-3 md:grid-cols-3">{meters.map((m) => <UsageMeter key={m.key} meter={m} />)}</ul>
            <PlanNotices planId={plan.planId} usage={usage} />
            {monthly === "over" && (
              <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                Superaste el tope de monto cobrado al mes de tu plan. Este mes no cambia nada: tienes un mes de gracia para decidir si pasas a un plan mayor.
              </p>
            )}
            <p className="text-xs text-slate-600">El mes cuenta en hora de Bogotá. Los links activos y los suscriptores activos (activos o pendientes de primer pago) son los de hoy.</p>
          </>
        ) : (
          <p className={`${CARD} text-sm text-slate-700`}>No pudimos cargar tu uso. Inténtalo de nuevo en un momento.</p>
        )}
      </section>

      <section aria-labelledby="comparar" className="space-y-3">
        <h2 id="comparar" className="font-bold">Compara los planes</h2>
        {interes === "error" && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100">No pudimos guardar tu interés. Inténtalo de nuevo.</p>}
        <ul className="grid gap-3 md:grid-cols-3">
          {shown.map((p) => {
            const soon = soonFeatures(p);
            const isCurrent = p.id === plan.planId;
            return (
              <li key={p.id} className={`${CARD} flex flex-col ${isCurrent ? "ring-2 ring-[#7C3AED]" : ""}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-lg font-extrabold">{p.nombre}</h3>
                  {isCurrent && <span className="rounded-full bg-[#EDE9FE] px-2 py-0.5 text-xs font-bold text-[#4C1D95]">Tu plan</span>}
                </div>
                <p className="mt-1 text-xl font-extrabold tabular-nums">
                  {p.priceCop === 0 ? "$0" : cop(p.priceCop ?? 0)}<span className="text-sm font-semibold text-slate-700">{p.priceCop === 0 ? "" : " al mes"}</span>
                </p>
                <ul className="mt-3 flex-1 space-y-1.5 text-sm text-slate-800">
                  <li>{limitText(p.maxActiveLinks, "link activo", "links activos")}</li>
                  <li>{limitText(p.maxActiveSubscribers, "suscriptor activo", "suscriptores activos")}</li>
                  <li>{lotusFeeText(p)}</li>
                  <li>{p.maxMonthlyCop === null ? "Sin tope de monto" : `Hasta ${cop(p.maxMonthlyCop)} cobrados al mes`}</li>
                  <li>{releaseLine(releaseDaysForPlan(p.id))}</li>
                  <li>{p.historyMonths === null ? "Historial completo" : `Historial de ${p.historyMonths} meses`}</li>
                  <li>{SUPPORT[p.support]}</li>
                  {soon.map((f) => <li key={f}>{f}{SOON}</li>)}
                </ul>
                {p.id !== "gratis" && (
                  interested.has(p.id) ? (
                    <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
                      Gracias, te avisaremos cuando abramos los pagos
                    </p>
                  ) : (
                    <form action={expressPlanInterestAction} className="mt-4">
                      <input type="hidden" name="plan" value={p.id} />
                      <button className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-sm font-bold text-white hover:bg-[#6D28D9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C1D95]">
                        <CalendarClock aria-hidden className="h-4 w-4" />Quiero este plan<span className="sr-only"> {p.nombre}</span>
                      </button>
                    </form>
                  )
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-slate-600">La comisión de Mercado Pago es la misma en todos los planes; el plazo de retiro solo cambia cuándo puedes retirar. Las funciones con «Próximamente» aún no están disponibles.</p>
      </section>

      {plan.userIsAdmin && (
        <section aria-labelledby="simular" className={`${CARD} border-dashed`}>
          <h2 id="simular" className="flex items-center gap-2 font-bold"><FlaskConical aria-hidden className="h-4 w-4" />Simular plan (solo administrador)</h2>
          <p className="mt-1 text-sm text-slate-700">Cambia los límites que se aplican a tu cuenta para probarlos. Solo tú lo ves; nadie más cambia.</p>
          {simular === "error" && <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100">No pudimos cambiar la simulación en este entorno.</p>}
          <form action={simulatePlanAction} className="mt-3 grid gap-2 sm:grid-cols-3">
            {([["beta", "Beta (Premium)", "premium"], ["gratis", "Gratis", "gratis"], ["pro", "Pro", "pro"]] as const).map(([value, label, id]) => {
              const active = id === plan.planId && (value === "beta" ? !plan.simulating : plan.simulating);
              return (
                <button key={value} name="simulate" value={value} aria-pressed={active}
                  className={`inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-semibold ring-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C1D95] ${active ? "bg-[#7C3AED] text-white ring-[#7C3AED]" : "bg-white text-[#5B21B6] ring-[#C9C2E8] hover:bg-[#F5F3FF]"}`}>
                  {label}
                </button>
              );
            })}
          </form>
        </section>
      )}
    </AppShell>
  );
}
