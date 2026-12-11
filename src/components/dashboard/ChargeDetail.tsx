"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { Transaction } from "@/lib/demo";
import { chargeNet } from "@/lib/netting";
import { cop, dayDate, shortDate } from "@/lib/format";

/** Etiqueta «sandbox» de todo cobro de prueba (B-25). */
export function SandboxPill({ className = "" }: { className?: string }) {
  return <span className={`rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 ${className}`}>sandbox</span>;
}

/**
 * Detalle de un cobro (B-25): bruto → comisión de Mercado Pago → IVA de la comisión → retenciones → neto, y
 * cuándo queda disponible el dinero. Usa <dialog> modal: el navegador da rol de diálogo, atrapa el foco,
 * cierra con Escape y devuelve el foco al botón que lo abrió. Hoja inferior en móvil, diálogo centrado en
 * escritorio.
 */
export function ChargeDetail({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const n = chargeNet(tx);

  useEffect(() => {
    const d = ref.current;
    // Sin `close()` en la limpieza: dispararía `onClose` (también al remontar en desarrollo) y lo cerraría al abrir.
    if (d && !d.open) d.showModal();
  }, []);

  if (!n) return null;
  const rows: { label: string; value: string; sign: "" | "−" }[] = [
    { label: "Comisión de Mercado Pago", value: cop(n.feeBase), sign: "−" },
    { label: "IVA de la comisión (19 %)", value: cop(n.feeVat), sign: "−" },
    ...(n.lotusFee > 0 ? [{ label: "Comisión de Lotus", value: cop(n.lotusFee), sign: "−" as const }] : []),
    { label: "Retenciones", value: cop(n.withholding), sign: "−" },
  ];

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-white p-0 text-[#131022] shadow-xl backdrop:bg-black/40 md:m-auto md:max-w-md md:rounded-3xl"
    >
      <div className="max-h-[85dvh] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-extrabold">Neto del cobro</h2>
            <p className="mt-0.5 break-words text-sm text-slate-700">{tx.customer}{tx.description ? ` · ${tx.description}` : ""}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>{shortDate(tx.date)}</span>
              {tx.sandbox && <SandboxPill />}
            </p>
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar detalle"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-[#F5F3FF]">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-700">Cobro al cliente</dt>
            <dd className="whitespace-nowrap font-bold tabular-nums">{cop(n.gross)}</dd>
          </div>
          {rows.map((r) => (
            <div key={r.label} className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-700">{r.label}</dt>
              <dd className="whitespace-nowrap font-semibold tabular-nums">
                <span aria-hidden="true">{r.sign} </span><span className="sr-only">menos </span>{r.value}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 border-t border-[#EEE9FB] pt-3">
            <dt className="font-extrabold">Neto</dt>
            <dd className="whitespace-nowrap text-xl font-extrabold tabular-nums text-[#5B21B6]">{cop(n.net)}</dd>
          </div>
        </dl>

        <p className="mt-4 rounded-xl bg-[#F5F3FF] p-3 text-sm font-semibold text-[#4C1D95]">
          {tx.releaseAt ? `Disponible el ${dayDate(tx.releaseAt)}` : "Mercado Pago aún no informa cuándo queda disponible."}
        </p>
        <p className="mt-3 text-xs text-slate-600">
          Importes reales que informa Mercado Pago, en pesos enteros. La comisión llega con el IVA incluido; el IVA se
          calcula como el 19 % de la comisión sin IVA.
        </p>
      </div>
    </dialog>
  );
}
