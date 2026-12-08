import type { InputHTMLAttributes, ReactNode } from "react";
import { CircleAlert } from "lucide-react";

/** Clase por defecto del input: 16 px (iOS no hace zoom), alto táctil, borde rojo si es inválido. */
export const AUTH_INPUT =
  "mt-1 min-h-12 w-full rounded-xl border border-[#C9C2E8] bg-white px-3.5 py-2.5 text-base text-[#131022] outline-none placeholder:text-slate-500 focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 aria-[invalid=true]:border-red-500 aria-[invalid=true]:focus:ring-red-500/20";

export function AuthField({
  label,
  error,
  hint,
  trailing,
  ...input
}: {
  label: string;
  error?: string;
  hint?: string;
  /** Contenido opcional posicionado a la derecha dentro del input (p. ej. el botón de mostrar contraseña). */
  trailing?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = input.id ?? input.name;
  const msgId = `${id}-msg`;
  const { className, ...rest } = input;
  const inputClass = className ?? `${AUTH_INPUT}${trailing ? " pr-14" : ""}`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-[#131022]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          {...rest}
          className={inputClass}
        />
        {trailing && <div className="absolute inset-y-0 right-0 flex items-center pr-1 pt-1">{trailing}</div>}
      </div>
      {(error || hint) && (
        <p id={msgId} className={`mt-1.5 flex items-start gap-1.5 text-sm ${error ? "text-red-700" : "text-slate-700"}`}>
          {error && <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />}
          <span>{error ?? hint}</span>
        </p>
      )}
    </div>
  );
}
