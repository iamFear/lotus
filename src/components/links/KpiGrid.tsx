/** Cuadrícula de indicadores: 2×2 en móvil, 4 en lg. Cifras tabulares que caben a 360 px. */
export function KpiGrid({ items }: { items: { label: string; value: string; hint: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {items.map((k) => (
        <div key={k.label} className="min-w-0 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#D9D3F0] sm:p-4">
          <dt className="text-xs font-semibold text-slate-700">{k.label}</dt>
          <dd className="mt-1 whitespace-nowrap text-[17px] font-extrabold tabular-nums sm:text-xl">{k.value}</dd>
          <dd className="mt-0.5 text-xs text-slate-600">{k.hint}</dd>
        </div>
      ))}
    </dl>
  );
}
