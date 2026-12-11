"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Gauge, LogOut } from "lucide-react";
import { signOutAction } from "@/app/auth/actions";

function initials(name?: string, business?: string): string {
  const src = (name && name.trim()) || (business && business.trim()) || "L";
  const parts = src.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "L") + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}

export interface AccountUser { name?: string; email?: string }

/**
 * Barra superior fija para móvil (md:hidden): marca + negocio y un botón avatar (44×44) que abre el
 * menú de cuenta con cierre de sesión. Escape y clic fuera lo cierran; el foco entra al primer ítem.
 */
export function MobileTopBar({
  business, user, demo, onLogout,
}: { business: string; user?: AccountUser; demo: boolean; onLogout?: () => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); btnRef.current?.focus(); }
    }
    function onDown(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  const itemClass =
    "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]";

  return (
    <div className="pt-safe sticky top-0 z-30 border-b border-[#D9D3F0] bg-white md:hidden">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2">
          <div aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#7C3AED] font-black text-white">◈</div>
          <span className="font-extrabold">Lotus</span>
          <span aria-hidden="true" className="text-[#C9C2E8]">/</span>
          <span className="truncate text-sm font-semibold text-slate-700">{business}</span>
        </div>
        <div ref={wrapRef} className="relative">
          <button
            ref={btnRef}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label="Menú de cuenta"
            aria-haspopup="true"
            aria-expanded={open}
            className="grid h-11 w-11 place-items-center rounded-full bg-[#EDE9FE] text-sm font-extrabold text-[#4C1D95] ring-1 ring-[#C9C2E8]"
          >
            {initials(user?.name, business)}
          </button>
          {open && (
            <div role="menu" aria-label="Cuenta" className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-[#D9D3F0]">
              <div className="px-3 py-2">
                {user?.name && <p className="truncate text-sm font-bold text-[#131022]">{user.name}</p>}
                {user?.email && <p className="truncate text-xs text-slate-700">{user.email}</p>}
                <p className="mt-1 inline-block rounded-full bg-[#F5F3FF] px-2 py-0.5 text-xs font-bold text-[#5B21B6]">
                  {demo ? "Modo simulado" : "Beta"}
                </p>
              </div>
              <div className="my-1 border-t border-[#EEE9FB]" />
              {!demo && (
                <Link href="/dashboard/plan" role="menuitem" onClick={() => setOpen(false)} className={itemClass}>
                  <Gauge aria-hidden="true" className="h-4 w-4" /> Mi plan y uso
                </Link>
              )}
              {onLogout ? (
                <button type="button" role="menuitem" onClick={onLogout} className={itemClass}>
                  <LogOut aria-hidden="true" className="h-4 w-4" /> Cerrar sesión
                </button>
              ) : (
                <form action={signOutAction}>
                  <button role="menuitem" className={itemClass}>
                    <LogOut aria-hidden="true" className="h-4 w-4" /> Cerrar sesión
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
