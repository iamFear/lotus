"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copiar link", className = "" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 2200);
  }
  return (
    <button
      type="button"
      onClick={copy}
      className={`min-h-11 rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF] ${className}`}
    >
      <span aria-live="polite">{state === "copied" ? "¡Copiado!" : state === "error" ? "No se pudo copiar" : label}</span>
    </button>
  );
}
