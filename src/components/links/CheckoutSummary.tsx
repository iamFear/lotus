import { cop, longDate } from "@/lib/format";
import { dueAt, summarizeTerms, type Frequency } from "@/lib/links/model";

export interface SummaryLink {
  title: string;
  description: string | null;
  amountCop: number;
  frequency: Frequency;
  installments: number | null;
  merchantName: string;
}

/**
 * Lo que el pagador ve de las condiciones: quién cobra, cuánto, cada cuánto, cuántas veces y el
 * total. Se usa igual en la vista previa del creador, en el detalle del link y en el checkout
 * público, para que el comercio vea exactamente lo que verá su cliente.
 */
export function CheckoutSummary({ link, startsAt }: { link: SummaryLink; startsAt?: Date }) {
  const terms = summarizeTerms(link);
  const first = startsAt ?? new Date();
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-[#5B21B6]">{link.merchantName || "Tu negocio"}</p>
      <h2 className="mt-1 break-words text-xl font-extrabold text-[#131022]">{link.title || "Nombre de tu cobro"}</h2>
      {link.description && <p className="mt-2 whitespace-pre-line break-words text-sm text-slate-700">{link.description}</p>}

      <p className="mt-4 text-4xl font-black tracking-tight tabular-nums text-[#131022]">
        {link.amountCop > 0 ? cop(link.amountCop) : "$ —"} <span className="text-base font-semibold tracking-normal text-slate-700">{terms.cadence}</span>
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-2.5 text-sm sm:gap-3">
        <div className="rounded-xl bg-[#F5F3FF] p-3">
          <dt className="text-xs font-semibold text-slate-700">Número de cobros</dt>
          <dd className="mt-0.5 font-bold tabular-nums">{terms.chargesLabel}</dd>
        </div>
        <div className="rounded-xl bg-[#F5F3FF] p-3">
          <dt className="text-xs font-semibold text-slate-700">Duración</dt>
          <dd className="mt-0.5 font-bold">{terms.durationLabel}</dd>
        </div>
        <div className="col-span-2 rounded-xl bg-[#F5F3FF] p-3">
          <dt className="text-xs font-semibold text-slate-700">{terms.totalCop === null ? "Total" : "Total a pagar"}</dt>
          <dd className="mt-0.5 font-bold tabular-nums">
            {terms.totalCop === null ? "Sin fecha de fin: pagas cada cuota hasta que cancelas." : link.amountCop > 0 ? cop(terms.totalCop) : "$ —"}
          </dd>
        </div>
      </dl>

      <p className="mt-4 text-sm text-slate-700">
        Hoy se cobra la primera cuota{link.amountCop > 0 ? ` de ${cop(link.amountCop)}` : ""}.
        {link.installments !== 1 && (
          <> La siguiente es el {longDate(dueAt(first, link.frequency, 1))}. Puedes cancelar cuando quieras.</>
        )}
      </p>
    </div>
  );
}
