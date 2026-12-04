"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { signUpAction, type AuthState } from "@/app/auth/actions";
import { AuthField } from "@/components/AuthField";
import { CAPTCHA_ENABLED, TurnstileField } from "@/components/TurnstileField";

export default function RegisterForm({ initialEmail }: { initialEmail: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(signUpAction, {});
  const [captchaOk, setCaptchaOk] = useState(!CAPTCHA_ENABLED);
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};

  if (state.checkEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-[#131022] shadow-md ring-1 ring-[#D9D3F0]">
          <h1 className="text-2xl font-extrabold">Revisa tu correo</h1>
          <p className="mt-2 text-sm text-slate-700" role="status">
            Si <strong>{state.checkEmail}</strong> puede registrarse, te enviamos un enlace para confirmar la cuenta.
            Ábrelo en este mismo navegador y luego <Link href="/login" className="font-bold text-[#7C3AED]">inicia sesión</Link>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-6">
      <form action={action} noValidate className="w-full max-w-md rounded-2xl bg-white p-8 text-[#131022] shadow-md ring-1 ring-[#D9D3F0]">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#7C3AED] text-xl font-black text-white">◈</div>
          <span className="font-extrabold">Lotus</span>
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">Crea tu cuenta</h1>
        <p className="text-sm text-slate-700">
          ¿Ya tienes cuenta? <Link href="/login" className="font-bold text-[#7C3AED]">Inicia sesión</Link>.
        </p>

        <div className="mt-5 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <AuthField label="Nombre" name="firstName" defaultValue={v.firstName} autoComplete="given-name" required maxLength={80} error={fe.firstName} />
            <AuthField label="Apellido" name="lastName" defaultValue={v.lastName} autoComplete="family-name" required maxLength={80} error={fe.lastName} />
          </div>
          <AuthField label="Correo" name="email" type="email" autoComplete="email" required defaultValue={v.email ?? initialEmail} placeholder="tu@empresa.co" error={fe.email} />
          <AuthField label="Celular" name="phone" defaultValue={v.phone} type="tel" autoComplete="tel-national" required placeholder="300 123 4567" error={fe.phone} />
          <AuthField label="Nombre del negocio (opcional)" name="businessName" defaultValue={v.businessName} autoComplete="organization" maxLength={120} placeholder="Hotel Casa Palma" error={fe.businessName} />
          <AuthField label="Contraseña" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} hint="Mínimo 8 caracteres, con letras y números." error={fe.password} />
        </div>

        <TurnstileField resetSignal={state} onSolved={setCaptchaOk} />

        {state.error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

        <button disabled={pending || !captchaOk} className="mt-5 w-full rounded-xl bg-[#7C3AED] py-3 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
          {pending ? "Creando…" : "Crear cuenta"}
        </button>
        <p className="mt-3 text-center text-xs text-slate-600">Tu cuenta empieza vacía: sin movimientos hasta que conectes tus cobros.</p>
      </form>
    </div>
  );
}
