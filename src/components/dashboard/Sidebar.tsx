"use client";

import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";

export type NavKey = "resumen" | "links" | "suscriptores";

interface Item { key: NavKey | "pagos" | "payouts" | "ajustes"; label: string; href?: string; needsAccount?: boolean }

const ITEMS: Item[] = [
  { key: "resumen", label: "Resumen", href: "/dashboard" },
  { key: "links", label: "Links de pago", href: "/dashboard/links", needsAccount: true },
  { key: "suscriptores", label: "Suscriptores", href: "/dashboard/suscriptores", needsAccount: true },
  { key: "pagos", label: "Pagos" },
  { key: "payouts", label: "Payouts" },
  { key: "ajustes", label: "Ajustes" },
];

function itemState(item: Item, demo: boolean) {
  if (!item.href) return "soon" as const;
  if (item.needsAccount && demo) return "account" as const;
  return "link" as const;
}

function LogoutButton({ onLogout, className, children }: { onLogout?: () => void; className: string; children: React.ReactNode }) {
  if (onLogout) return <button type="button" onClick={onLogout} className={className}>{children}</button>;
  return (
    <form action={signOutAction}>
      <button className={`${className} w-full`}>{children}</button>
    </form>
  );
}

/** Barra lateral de escritorio. En móvil la navegación va en `MobileNav`. */
export function Sidebar({ business, active, demo, onLogout }: { business: string; active: NavKey; demo: boolean; onLogout?: () => void }) {
  return (
    <aside className="hidden w-60 shrink-0 flex-col bg-[#5B21B6] p-5 text-white md:flex">
      <div className="flex items-center gap-2">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-xl font-black text-[#7C3AED]">◈</div>
        <div>
          <p className="font-extrabold leading-none">Lotus</p>
          <p className="text-xs text-white/70">{business}</p>
        </div>
      </div>
      <nav aria-label="Principal" className="mt-8 space-y-1 text-sm">
        {ITEMS.map((item) => {
          const state = itemState(item, demo);
          if (state === "link")
            return (
              <Link key={item.key} href={item.href!} aria-current={item.key === active ? "page" : undefined}
                className={`block rounded-lg px-3 py-2 ${item.key === active ? "bg-white/15 font-bold" : "text-white/90 hover:bg-white/10"}`}>
                {item.label}
              </Link>
            );
          return (
            <p key={item.key} className="rounded-lg px-3 py-2 text-white/70">
              {item.label} · {state === "account" ? "con cuenta real" : "pronto"}
            </p>
          );
        })}
      </nav>
      <div className="mt-auto rounded-xl bg-white/5 p-3 text-xs text-white/85 ring-1 ring-white/10">
        <p className="font-bold text-white">{demo ? "Modo simulado" : "Beta"}</p>
        <p className="mt-1">{demo ? "Valores ficticios. Sin cargos reales." : "Cuenta real. Cobros de prueba: ningún cargo es real."}</p>
      </div>
      <LogoutButton onLogout={onLogout} className="mt-3 rounded-xl border border-white/15 py-2 text-sm text-white/90 hover:text-white">
        Cerrar sesión
      </LogoutButton>
    </aside>
  );
}

/** Navegación horizontal para pantallas pequeñas (la barra lateral se oculta bajo md). */
export function MobileNav({ active, demo }: { active: NavKey; demo: boolean }) {
  const items = ITEMS.filter((i) => i.href && !(i.needsAccount && demo));
  return (
    <nav aria-label="Principal" className="nice-scroll flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden">
      {items.map((item) => (
        <Link key={item.key} href={item.href!} aria-current={item.key === active ? "page" : undefined}
          className={`min-h-11 shrink-0 rounded-lg px-3 py-2.5 text-sm font-semibold ${item.key === active ? "bg-[#7C3AED] text-white" : "text-[#5B21B6]"}`}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
