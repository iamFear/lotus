const STYLES: Record<string, string> = {
  activo: "bg-emerald-50 text-emerald-800",
  activa: "bg-emerald-50 text-emerald-800",
  pausado: "bg-amber-50 text-amber-800",
  archivado: "bg-slate-100 text-slate-700",
  completada: "bg-[#F5F3FF] text-[#5B21B6]",
  cancelada: "bg-red-50 text-red-700",
  pendiente: "bg-amber-50 text-amber-800",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${STYLES[status] ?? "bg-slate-100 text-slate-700"}`}>
      {status}
    </span>
  );
}
