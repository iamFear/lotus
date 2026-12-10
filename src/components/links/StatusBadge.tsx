const STYLES: Record<string, { label: string; box: string; dot: string }> = {
  activo: { label: "Activo", box: "bg-emerald-50 text-emerald-900 ring-emerald-200", dot: "bg-emerald-600" },
  activa: { label: "Activa", box: "bg-emerald-50 text-emerald-900 ring-emerald-200", dot: "bg-emerald-600" },
  pausado: { label: "Pausado", box: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-600" },
  pendiente: { label: "Pendiente", box: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-600" },
  archivado: { label: "Archivado", box: "bg-slate-100 text-slate-800 ring-slate-300", dot: "bg-slate-500" },
  completada: { label: "Completada", box: "bg-[#F5F3FF] text-[#4C1D95] ring-[#D9D3F0]", dot: "bg-[#7C3AED]" },
  cancelando: { label: "Cancelación en curso", box: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-600" },
  cancelada: { label: "Cancelada", box: "bg-red-50 text-red-900 ring-red-200", dot: "bg-red-600" },
};

/** Pastilla de estado: punto de color + texto (no depende solo del color). */
export function StatusBadge({ status }: { status: string }) {
  const s = STYLES[status] ?? { label: status, box: "bg-slate-100 text-slate-800 ring-slate-300", dot: "bg-slate-500" };
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${s.box}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
