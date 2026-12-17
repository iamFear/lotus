"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert, Loader2, MailCheck } from "lucide-react";
import { signUpAction, type AuthState } from "@/app/auth/actions";
import { AuthField } from "@/components/AuthField";
import { Brand } from "@/components/Brand";
import { CAPTCHA_ENABLED, CaptchaField } from "@/components/CaptchaField";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { PasswordField } from "@/components/PasswordField";

const SHELL = "flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#ECE9F7] px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6";
const CARD = "w-full max-w-md rounded-2xl bg-white p-6 text-[#131022] shadow-md ring-1 ring-[#D9D3F0] sm:p-8";

export default function RegisterForm({ initialEmail }: { initialEmail: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signUpAction, {});
  const [captchaOk, setCaptchaOk] = useState(!CAPTCHA_ENABLED);
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};

  if (state.checkEmail) {
    return (
      <div className={SHELL}>
        <Brand />
        <div className={CARD}>
          <span aria-hidden className="grid size-12 place-items-center rounded-full bg-[#F5F3FF] text-[#7C3AED]"><MailCheck className="size-6" /></span>
          <h1 className="mt-4 text-2xl font-extrabold">Revisa tu correo</h1>
          <p className="mt-2 text-sm text-slate-700" role="status">
            Si <strong className="break-all">{state.checkEmail}</strong> puede registrarse, te enviamos un enlace para confirmar la cuenta.
            Ábrelo en este mismo navegador y luego{" "}
            <Link href="/login" className="font-bold text-[#6D28D9] underline">inicia sesión</Link>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={SHELL}>
      <Brand />
      <form action={action} noValidate className={CARD}>
        <h1 className="text-2xl font-extrabold">Crea tu cuenta</h1>
        <p className="mt-1 text-sm text-slate-700">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-[#6D28D9] underline-offset-2 hover:underline">Inicia sesión</Link>
        </p>

        <div className="mt-3 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <AuthField label="Nombre" name="firstName" defaultValue={v.firstName} autoComplete="given-name" enterKeyHint="next" required maxLength={80} error={fe.firstName} />
            <AuthField label="Apellido" name="lastName" defaultValue={v.lastName} autoComplete="family-name" enterKeyHint="next" required maxLength={80} error={fe.lastName} />
          </div>
          <AuthField
            label="Correo" name="email" type="email" autoComplete="email" inputMode="email" enterKeyHint="next"
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            required defaultValue={v.email ?? initialEmail} placeholder="tu@empresa.co" error={fe.email}
          />
          <AuthField label="Celular" name="phone" defaultValue={v.phone} type="tel" inputMode="tel" autoComplete="tel-national" enterKeyHint="next" required placeholder="300 123 4567" error={fe.phone} />
          <AuthField label="Nombre del negocio (opcional)" name="businessName" defaultValue={v.businessName} autoComplete="organization" enterKeyHint="next" maxLength={120} placeholder="Hotel Casa Palma" error={fe.businessName} />
          <PasswordField label="Contraseña" name="password" autoComplete="new-password" enterKeyHint="go" required minLength={8} maxLength={72} hint="Mínimo 8 caracteres, con letras y números." error={fe.password} />
        </div>

        <CaptchaField resetSignal={state} onSolved={setCaptchaOk} />

        {state.error && (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{state.error}</span>
          </p>
        )}

        <button disabled={pending || !captchaOk} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-base font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
          {pending && <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />}
          {pending ? "Creando…" : "Crear cuenta"}
        </button>
        <p className="mt-3 text-center text-sm text-slate-700">Tu cuenta empieza vacía: sin movimientos hasta que conectes tus cobros.</p>
        <LegalLinks className="mt-1 justify-center" />
      </form>
    </div>
  );
}
