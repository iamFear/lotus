"use client";

import Link from "next/link";
import { LayoutDashboard, Link as LinkIcon, Lock, Settings, Users } from "lucide-react";
import type { NavKey } from "./Sidebar";

const ITEMS: { key: NavKey; label: string; href: string; needsAccount?: boolean; Icon: typeof Users }[] = [
  { key: "resumen", label: "Resumen", href: "/dashboard", Icon: LayoutDashboard },
  { key: "links", label: "Links", href: "/dashboard/links", needsAccount: true, Icon: LinkIcon },
  { key: "suscriptores", label: "Suscriptores", href: "/dashboard/suscriptores", needsAccount: true, Icon: Users },
  { key: "ajustes", label: "Ajustes", href: "/dashboard/ajustes", needsAccount: true, Icon: Settings },
];

/** Barra de navegación inferior fija, solo en móvil. En modo demo, Links, Suscriptores y Ajustes llevan a /register. */
export function MobileBottomNav({ active, demo }: { active: NavKey; demo: boolean }) {
  return (
    <nav
      aria-label="Principal"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#D9D3F0] bg-white md:hidden"
    >
      <ul className="grid grid-cols-4">
        {ITEMS.map(({ key, label, href, needsAccount, Icon }) => {
          const locked = demo && !!needsAccount;
          const isActive = key === active;
          return (
            <li key={key}>
              <Link
                href={locked ? "/register" : href}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs ${
                  isActive ? "font-bold text-[#5B21B6]" : "font-semibold text-slate-700"
                }`}
              >
                {isActive && <span aria-hidden="true" className="absolute inset-x-6 top-0 h-0.5 rounded-b-full bg-[#7C3AED]" />}
                <span className={`relative grid h-7 w-12 place-items-center rounded-full ${isActive ? "bg-[#EDE9FE]" : ""}`}>
                  <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={isActive ? 2.5 : 2} />
                  {locked && (
                    <span role="img" aria-label="requiere cuenta real" className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-white ring-1 ring-[#C9C2E8]">
                      <Lock aria-hidden="true" className="h-2.5 w-2.5 text-[#5B21B6]" />
                    </span>
                  )}
                </span>
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
