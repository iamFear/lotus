"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";

/**
 * Copia `text` al portapapeles con feedback visible («Copiado», ~2 s) y anuncio en aria-live.
 * `iconOnly` muestra un botón cuadrado de 44 px (el nombre accesible es `label`).
 */
export function CopyButton({
  text, label = "Copiar link", className = "", iconOnly = false,
}: { text: string; label?: string; className?: string; iconOnly?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("error");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  const Icon = state === "copied" ? Check : state === "error" ? X : Copy;
  const visible = state === "copied" ? "Copiado" : state === "error" ? "No se pudo copiar" : label;
  const announce = state === "copied" ? "Link copiado al portapapeles" : state === "error" ? "No se pudo copiar. Selecciona el link y cópialo a mano." : "";
  const tone = state === "copied" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : state === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-[#C9C2E8] bg-white text-[#5B21B6] hover:bg-[#F5F3FF]";

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? visible : undefined}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors ${iconOnly ? "w-11 shrink-0" : "px-4"} ${tone} ${className}`}
      >
        <Icon aria-hidden className="h-4 w-4 shrink-0" />
        {!iconOnly && <span>{visible}</span>}
      </button>
      <span aria-live="polite" role="status" className="sr-only">{announce}</span>
    </>
  );
}
