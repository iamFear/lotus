"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { registerLocal } from "@/lib/demo";

function RegisterInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState("");
  const [business, setBusiness] = useState("");
  const [email, setEmail] = useState(params.get("email") || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    await new Promise((r) => setTimeout(r, 400));
    const res = registerLocal(email, password, name, business);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    router.push("/dashboard");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-2xl bg-white p-8 text-[#131022] shadow-xl ring-1 ring-[#D9D3F0] shadow-md">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#7C3AED] text-xl font-black text-white">◈</div>
          <span className="font-extrabold">Lotus</span>
          <span className="ml-auto rounded-full bg-[#F5F3FF] px-2 py-0.5 text-xs font-semibold text-[#5B21B6]">Blanco + morado</span>
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">Crea tu cuenta</h1>
        <p className="text-sm text-slate-700">Si la cuenta no existe, aquí la creas. Si ya existe, <Link href="/login" className="font-bold text-[#7C3AED]">inicia sesión</Link>.</p>

        <div className="mt-5 grid gap-3">
          <input className="w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15" placeholder="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15" placeholder="Nombre del negocio (ej. Hotel Casa Palma)" value={business} onChange={(e) => setBusiness(e.target.value)} />
          <input className="w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15" placeholder="tu@empresa.co" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="w-full rounded-xl border border-[#C9C2E8] px-3 py-2.5 outline-none focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/15" placeholder="Contraseña (mín. 6 caracteres)" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <button disabled={loading} className="mt-5 w-full rounded-xl bg-[#7C3AED] py-3 text-sm font-bold text-white hover:bg-[#6D28D9] disabled:opacity-60">
          {loading ? "Creando…" : "Crear cuenta y ver demo"}
        </button>
        <p className="mt-3 text-center text-xs text-slate-600">Al crearla generamos 12 meses de transacciones ficticias para ti.</p>
      </form>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-10">Cargando…</div>}>
      <RegisterInner />
    </Suspense>
  );
}
