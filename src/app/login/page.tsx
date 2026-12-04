"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginLocal } from "@/lib/demo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("demo@lotus.co");
  const [password, setPassword] = useState("lotus123");
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);

  function ensureDemoAccount() {
    try {
      const raw = localStorage.getItem("lotus_users_v1");
      const users = raw ? JSON.parse(raw) : [];
      if (!users.some((u: { email: string }) => u.email === "demo@lotus.co")) {
        import("@/lib/demo").then(({ registerLocal }) => {
          registerLocal("demo@lotus.co", "lotus123", "Demo Lotus", "Hotel Casa Palma");
        });
      }
    } catch {}
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotFound(false);
    setLoading(true);
    ensureDemoAccount();
    await new Promise((r) => setTimeout(r, 350));
    const res = loginLocal(email, password);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      setNotFound(!!res.notFound);
      return;
    }
    router.push("/dashboard");
  }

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
        <form onSubmit={onSubmit} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl ring-1 ring-[#D9D3F0] shadow-md">
          <h1 className="text-2xl font-extrabold text-[#131022]">Bienvenido de nuevo</h1>
          <p className="mt-1 text-sm text-slate-700">Ingresa para ver tu dashboard de 12 meses.</p>

          <label className="mt-6 block text-sm font-semibold">Correo</label>
          <input
            className="mt-1 w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20"
            value={email} onChange={(e) => setEmail(e.target.value)} type="email" required
            placeholder="tu@empresa.co"
          />
          <label className="mt-4 block text-sm font-semibold">Contraseña</label>
          <input
            className="mt-1 w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20"
            value={password} onChange={(e) => setPassword(e.target.value)} type="password" required
            placeholder="••••••••"
          />

          {error && (
            <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">
              {error}
              {notFound && (
                <Link href={`/register?email=${encodeURIComponent(email)}`} className="mt-2 block font-bold underline">
                  Crear cuenta con este correo →
                </Link>
              )}
            </div>
          )}

          <button
            disabled={loading}
            className="mt-6 w-full rounded-xl bg-[#7C3AED] py-3 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60"
          >
            {loading ? "Verificando…" : "Entrar al dashboard"}
          </button>

          <p className="mt-4 text-center text-sm text-slate-700">
            ¿No tienes cuenta? <Link href="/register" className="font-bold text-[#7C3AED]">Créala gratis</Link>
          </p>
          <button
            type="button"
            onClick={() => { setEmail("demo@lotus.co"); setPassword("lotus123"); }}
            className="mt-3 w-full rounded-xl bg-[#F5F3FF] py-2.5 text-sm font-bold text-[#5B21B6] ring-1 ring-[#DDD6FE]"
          >
            Usar cuenta demo (demo@lotus.co / lotus123)
          </button>
        </form>
      </div>
    </div>
  );
}
