"use client";

import Link from "next/link";
import { Gauge, LayoutDashboard, Link as LinkIcon, Settings, Users } from "lucide-react";
import { signOutAction } from "@/app/auth/actions";

export type NavKey = "resumen" | "links" | "suscriptores" | "plan" | "ajustes";

interface Item { key: NavKey | "pagos" | "payouts"; label: string; href?: string; needsAccount?: boolean; Icon?: typeof Users }

const ITEMS: Item[] = [
  { key: "resumen", label: "Resumen", href: "/dashboard", Icon: LayoutDashboard },
  { key: "links", label: "Links de pago", href: "/dashboard/links", needsAccount: true, Icon: LinkIcon },
  { key: "suscriptores", label: "Suscriptores", href: "/dashboard/suscriptores", needsAccount: true, Icon: Users },
  { key: "pagos", label: "Pagos" },
  { key: "payouts", label: "Payouts" },
  { key: "plan", label: "Mi plan", href: "/dashboard/plan", needsAccount: true, Icon: Gauge },
  { key: "ajustes", label: "Ajustes y saldo", href: "/dashboard/ajustes", needsAccount: true, Icon: Settings },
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

/** Barra lateral de escritorio. En móvil la navegación va en `MobileBottomNav`. */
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
                className={`flex items-center gap-2 rounded-lg px-3 py-2 ${item.key === active ? "bg-white/15 font-bold" : "text-white/90 hover:bg-white/10"}`}>
                {item.Icon && <item.Icon aria-hidden="true" className="h-4 w-4" />}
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
