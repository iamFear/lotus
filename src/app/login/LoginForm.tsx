"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInAction, type AuthState } from "@/app/auth/actions";
import { AuthField } from "@/components/AuthField";
import { CAPTCHA_ENABLED, TurnstileField } from "@/components/TurnstileField";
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
    <div className="flex min-h-screen bg-[#ECE9F7]">
      <div className="hidden flex-1 bg-[#7C3AED] p-10 text-white md:flex md:flex-col md:justify-between">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-xl font-black text-[#7C3AED]">◈</div>
          <span className="text-lg font-extrabold">Lotus</span>
        </div>
        <div>
          <h2 className="text-3xl font-extrabold leading-tight">Tus pagos,<br />por fin entendibles.</h2>
          <p className="mt-3 max-w-sm text-white/80">PSE, Nequi, Bre-B y tarjetas en un solo panel. Neto real después de comisiones y retenciones.</p>
          <div className="mt-6 grid grid-cols-3 gap-3 text-center">
            {[["2.99%", "take rate objetivo"], ["T+1", "desembolso"], ["+20M", "usuarios Nequi"]].map(([v, k]) => (
              <div key={k} className="rounded-xl bg-white/10 p-3 ring-1 ring-white/20">
                <p className="text-lg font-extrabold">{v}</p>
                <p className="text-xs text-white/90">{k}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-white/85">Simulación — ningún cargo es real en esta fase.</p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-[#ECE9F7] p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-md ring-1 ring-[#D9D3F0]">
          <form action={action} noValidate>
            <h1 className="text-2xl font-extrabold text-[#131022]">Bienvenido de nuevo</h1>
            <p className="mt-1 text-sm text-slate-700">Ingresa para ver tu dashboard.</p>

            <div className="mt-6 space-y-4">
              <AuthField label="Correo" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} placeholder="tu@empresa.co" />
              <AuthField label="Contraseña" name="password" type="password" autoComplete="current-password" required placeholder="••••••••" />
            </div>

            <TurnstileField resetSignal={state} onSolved={setCaptchaOk} />

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{error}</p>
            )}

            <button
              disabled={pending || !captchaOk}
              className="mt-6 w-full rounded-xl bg-[#7C3AED] py-3 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60"
            >
              {pending ? "Verificando…" : "Entrar al dashboard"}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-slate-700">
            ¿No tienes cuenta? <Link href="/register" className="font-bold text-[#7C3AED]">Créala gratis</Link>
          </p>

          <div className="mt-5 border-t border-[#EDE9FE] pt-4">
            <button
              type="button"
              onClick={openDemo}
              className="w-full rounded-xl bg-[#F5F3FF] py-2.5 text-sm font-bold text-[#5B21B6] ring-1 ring-[#DDD6FE]"
            >
              Explorar la demo con datos ficticios
            </button>
            {demoError && <p role="alert" className="mt-2 text-sm text-red-700">{demoError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
