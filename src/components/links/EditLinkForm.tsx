"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { updateLinkTextAction, type LinkFormState } from "@/app/dashboard/links/actions";
import { AuthField } from "@/components/AuthField";
import { DESCRIPTION_MAX, TITLE_MAX } from "@/lib/links/model";

export function EditLinkForm({ id, title, description }: { id: string; title: string; description: string }) {
  const [state, action, pending] = useActionState<LinkFormState, FormData>(updateLinkTextAction, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <AuthField label="Nombre del cobro" name="title" required maxLength={TITLE_MAX} defaultValue={state.values?.title ?? title} error={fe.title} />
      <div>
        <label htmlFor="edit-description" className="block text-sm font-semibold">Descripción</label>
        <textarea id="edit-description" name="description" rows={4} maxLength={DESCRIPTION_MAX} defaultValue={state.values?.description ?? description}
          className="mt-1 w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 text-base outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20" />
        {fe.description && <p className="mt-1 text-xs text-red-700">{fe.description}</p>}
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button disabled={pending} aria-busy={pending || undefined} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
          {pending && <LoaderCircle aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
          {pending ? "Guardando…" : "Guardar cambios"}
        </button>
        {!state.error && !state.fieldErrors && state.values && <span role="status" className="text-xs text-emerald-700">Guardado</span>}
      </div>
    </form>
  );
}
