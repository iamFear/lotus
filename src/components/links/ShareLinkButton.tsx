"use client";

import { useEffect, useRef, useState } from "react";
import { Check, MessageCircle, Share2 } from "lucide-react";

/** Texto que acompaña el link al compartirlo. */
export const shareText = (title: string) => `${title}: suscríbete aquí`;

/**
 * Compartir: en móvil abre la hoja nativa (`navigator.share`); si no existe, copia el link.
 */
export function ShareLinkButton({
  url, title, className = "",
}: { url: string; title: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function flash(next: "copied" | "error") {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  async function share() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: shareText(title), url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // la persona cerró la hoja
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("copied");
    } catch {
      flash("error");
    }
  }

  const Icon = state === "copied" ? Check : Share2;
  return (
    <>
      <button
        type="button"
        onClick={share}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-sm font-bold text-white hover:bg-[#6D28D9] ${className}`}
      >
        <Icon aria-hidden className="h-4 w-4 shrink-0" />
        {state === "copied" ? "Link copiado" : state === "error" ? "No se pudo copiar" : "Compartir"}
      </button>
      <span aria-live="polite" role="status" className="sr-only">
        {state === "copied" ? "Link copiado al portapapeles" : state === "error" ? "No se pudo copiar el link" : ""}
      </span>
    </>
  );
}

/** Enlace para enviar el link por WhatsApp (el canal principal de cobro). */
export function WhatsAppShareLink({
  url, title, className = "",
}: { url: string; title: string; className?: string }) {
  const href = `https://wa.me/?text=${encodeURIComponent(`${shareText(title)} ${url}`)}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-4 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF] ${className}`}
    >
      <MessageCircle aria-hidden className="h-4 w-4 shrink-0" />
      Enviar por WhatsApp
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  );
}
