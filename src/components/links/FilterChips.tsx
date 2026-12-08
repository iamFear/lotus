import Link from "next/link";

/** Chips de filtro en una fila con desplazamiento propio (no desborda la página). */
export function FilterChips({
  label, items,
}: { label: string; items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <nav aria-label={label} className="nice-scroll -mb-1 flex gap-2 overflow-x-auto pb-1">
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${it.active ? "bg-[#7C3AED] text-white" : "bg-white text-[#5B21B6] ring-1 ring-[#D9D3F0] hover:bg-[#F5F3FF]"}`}
        >
          {it.label}
          {it.count !== undefined && <span className={`text-xs tabular-nums ${it.active ? "text-white/90" : "text-slate-600"}`}>{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
