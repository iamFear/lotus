"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

/** Botón de envío con estado pendiente (usa el `<form>` que lo contiene). */
export function SubmitButton({
  children, icon, className = "", pendingLabel,
}: { children: React.ReactNode; icon?: React.ReactNode; className?: string; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#C9C2E8] bg-white px-3 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF] disabled:opacity-60 ${className}`}
    >
      {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : icon}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
