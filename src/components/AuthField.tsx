import type { InputHTMLAttributes } from "react";

const INPUT =
  "mt-1 w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 aria-[invalid=true]:border-red-400";

export function AuthField({
  label,
  error,
  hint,
  ...input
}: { label: string; error?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = input.id ?? input.name;
  const msgId = `${id}-msg`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        className={INPUT}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
        {...input}
      />
      {(error || hint) && (
        <p id={msgId} className={`mt-1 text-xs ${error ? "text-red-700" : "text-slate-600"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
