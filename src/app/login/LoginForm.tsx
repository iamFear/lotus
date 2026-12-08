"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, FlaskConical, Loader2 } from "lucide-react";
import { signInAction, type AuthState } from "@/app/auth/actions";
import { AuthField } from "@/components/AuthField";
import { Brand } from "@/components/Brand";
import { CAPTCHA_ENABLED, CaptchaField } from "@/components/CaptchaField";
import { PasswordField } from "@/components/PasswordField";
import { loginLocal, registerLocal } from "@/lib/demo";

const DEMO_EMAIL = "demo@lotus.co";
const DEMO_PASSWORD = "lotus123";

export default function LoginForm({ confirmError }: { confirmError: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<AuthState, FormData>(signInAction, {});
  const [demoError, setDemoError] = useState("");
  const [captchaOk, setCaptchaOk] = useState(!CAPTCHA_ENABLED);

  // La cuenta demo es local y solo se activa al pedirla explícitamente.
  function openDemo() {
    setDemoError("");
    let res = loginLocal(DEMO_EMAIL, DEMO_PASSWORD);
    if (res.notFound) {
      registerLocal(DEMO_EMAIL, DEMO_PASSWORD, "Demo Lotus", "Hotel Casa Palma");
      res = loginLocal(DEMO_EMAIL, DEMO_PASSWORD);
    }
    if (res.error) return setDemoError(res.error);
    router.push("/dashboard");
  }

  const error = state.error ?? (confirmError ? "El enlace de confirmación no es válido o ya venció. Inicia sesión o regístrate de nuevo." : "");

  return (
    <div className="flex min-h-dvh bg-[#ECE9F7]">
      <div className="hidden flex-1 bg-[#7C3AED] p-10 text-white md:flex md:flex-col md:justify-between">
        <Brand tone="light" />
        <div>
          <h2 className="text-3xl font-extrabold leading-tight">Tus cobros,<br />por fin entendibles.</h2>
          <p className="mt-3 max-w-sm text-white/90">Lotus te muestra cuánto recibiste, cuánto enviaste y qué explica tu neto, en pesos colombianos.</p>
          <ul className="mt-6 grid max-w-sm gap-3 text-sm">
            {[
              ["Cuánto recibiste", "Ingresos aprobados del periodo, sin mezclar lo que enviaste."],
              ["Qué explica tu neto", "Comisiones, IVA y retenciones separados, para no adivinar."],
              ["Links de cobro recurrente", "Crea una suscripción y compártela; el checkout de prueba ya funciona."],
            ].map(([t, d]) => (
              <li key={t} className="rounded-xl bg-white/10 p-3 ring-1 ring-white/20">
                <p className="font-bold">{t}</p>
                <p className="mt-0.5 text-white/90">{d}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/90">Beta: ningún cobro es real en esta fase.</p>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-[#ECE9F7] px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="md:hidden"><Brand /></div>
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-md ring-1 ring-[#D9D3F0] sm:p-8">
          <form action={action} noValidate>
            <h1 className="text-2xl font-extrabold text-[#131022]">Bienvenido de nuevo</h1>
            <p className="mt-1 text-sm text-slate-700">Ingresa para ver tu dashboard.</p>

            <div className="mt-6 space-y-4">
              <AuthField
                label="Correo" name="email" type="email" autoComplete="email" inputMode="email" enterKeyHint="next"
                autoCapitalize="none" autoCorrect="off" spellCheck={false}
                required defaultValue={state.values?.email} placeholder="tu@empresa.co"
              />
              <PasswordField label="Contraseña" name="password" autoComplete="current-password" enterKeyHint="go" required placeholder="Tu contraseña" />
            </div>

            <CaptchaField resetSignal={state} onSolved={setCaptchaOk} />

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <button
              disabled={pending || !captchaOk}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 text-base font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60"
            >
              {pending && <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />}
              {pending ? "Verificando…" : "Entrar al dashboard"}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-700">
            ¿No tienes cuenta?{" "}
            <Link href="/register" className="inline-flex min-h-11 items-center font-bold text-[#6D28D9] underline-offset-2 hover:underline">Créala gratis</Link>
          </p>

          <div className="mt-2 border-t border-[#EDE9FE] pt-4">
            <button
              type="button"
              onClick={openDemo}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F5F3FF] px-4 text-sm font-bold text-[#5B21B6] ring-1 ring-[#DDD6FE] hover:bg-[#EDE9FE]"
            >
              <FlaskConical aria-hidden className="size-4" />
              Explorar la demo con datos ficticios
            </button>
            {demoError && <p role="alert" className="mt-2 text-sm text-red-700">{demoError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
