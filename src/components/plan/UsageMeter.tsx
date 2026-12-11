import { AlertTriangle, CheckCircle2, Infinity as InfinityIcon, OctagonAlert } from "lucide-react";
import type { Meter } from "@/lib/plan/usage";
import { cop, num } from "@/lib/format";

const fmt = (m: Meter, v: number) => (m.key === "monthly" ? cop(v) : num(v));

/**
 * Barra de uso con nombre accesible y estado en TEXTO (no solo color): role=progressbar con valor,
 * y una línea que dice si está bien, al 80 % o en el tope.
 */
export function UsageMeter({ meter }: { meter: Meter }) {
  const { label, used, limit, percent, level } = meter;
  const bar = level === "full" ? "bg-red-600" : level === "warn" ? "bg-amber-500" : "bg-[#7C3AED]";
  const status =
    level === "unlimited" ? { Icon: InfinityIcon, text: "Sin tope en tu plan", cls: "text-slate-700" } :
    level === "full" ? { Icon: OctagonAlert, text: meter.key === "monthly" ? "Llegaste al tope del mes" : "Llegaste al límite", cls: "text-red-700" } :
    level === "warn" ? { Icon: AlertTriangle, text: "Estás al 80 % o más", cls: "text-amber-800" } :
    { Icon: CheckCircle2, text: "Dentro del límite", cls: "text-emerald-800" };
  const id = `meter-${meter.key}`;

  return (
    <li className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p id={id} className="font-bold">{label}</p>
        <p className="whitespace-nowrap text-sm tabular-nums text-slate-700">
          <span className="font-extrabold text-[#131022]">{fmt(meter, used)}</span>
          {limit !== null ? <> de {fmt(meter, limit)}</> : <> · ilimitado</>}
        </p>
      </div>
      {limit !== null && percent !== null && (
        <div
          role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
          aria-valuetext={`${fmt(meter, used)} de ${fmt(meter, limit)}, ${percent} %`}
          className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#EDE9FE]"
        >
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${percent}%` }} />
        </div>
      )}
      <p className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${status.cls}`}>
        <status.Icon aria-hidden className="h-4 w-4 shrink-0" />{status.text}
      </p>
    </li>
  );
}
