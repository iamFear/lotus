import Link from "next/link";

const methods = ["Tarjeta", "PSE", "Nequi", "Bre-B", "Daviplata", "Efecty"];
const bullets = [
  { t: "Links y QR en segundos", d: "Cobra por WhatsApp sin página web. Ideal para freelancers y hoteles boutique." },
  { t: "Conciliación clara", d: "Separamos comisión, IVA 19% y retenciones (renta/ICA) para que entiendas tu neto real." },
  { t: "API estilo Stripe", d: "Checkout, webhooks firmados y SDK TypeScript. Sandbox gratuito desde el día uno." },
  { t: "Dashboard que explica el negocio", d: "Volumen por día, semana, mes y año. Ticket promedio, aprobación y métodos." },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-[#ECE9F7] text-[#131022]">
      {/* Nav */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#7C3AED] text-xl font-black text-white">◈</div>
          <span className="text-lg font-extrabold tracking-tight">Lotus</span>
          <span className="ml-2 rounded-full bg-[#F5F3FF] px-2 py-0.5 text-xs font-semibold text-[#5B21B6]">Beta · Colombia</span>
        </div>
        <nav className="flex items-center gap-3">
          <Link href="/login" className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:text-[#5B21B6]">Entrar</Link>
          <Link href="/register" className="rounded-lg bg-[#7C3AED] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6D28D9]">Crear cuenta</Link>
        </nav>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-6xl px-6 pb-16 pt-10">
        <div className="grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <p className="mb-4 inline-block rounded-full bg-[#F5F3FF] px-3 py-1 text-xs font-semibold text-[#5B21B6] ring-1 ring-[#DDD6FE]">
              El Stripe que Colombia estaba esperando · PSE + Nequi + Bre-B
            </p>
            <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">
              Cobra en Colombia<br />sin enredos<span className="text-[#7C3AED]">.</span>
            </h1>
            <p className="mt-4 max-w-md text-slate-600">
              Links de pago, checkout y dashboard con tus transacciones de los últimos 12 meses.
              Simulación funcional lista para tu equipo — sin pagos reales en esta fase.
            </p>
            <div className="mt-6 flex gap-3">
              <Link href="/register" className="rounded-xl bg-[#7C3AED] px-5 py-3 text-sm font-bold text-white hover:bg-[#6D28D9]">Empezar gratis</Link>
              <Link href="/login" className="rounded-xl border border-[#DDD6FE] px-5 py-3 text-sm font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]">Ver demo</Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              {methods.map((m) => (
                <span key={m} className="rounded-full bg-[#F5F3FF] px-3 py-1 text-xs font-medium text-[#5B21B6] ring-1 ring-[#DDD6FE]">{m}</span>
              ))}
            </div>
            <p className="mt-4 text-xs text-slate-700">Demo: usa demo@lotus.co / lotus123 — o crea tu cuenta, queda guardada en tu navegador.</p>
          </div>

          {/* Mock dashboard preview */}
          <div className="rounded-2xl bg-white p-5 text-[#131022] shadow-xl ring-1 ring-[#D9D3F0] shadow-md">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Resumen · Últimos 30 días</p>
              <span className="rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-semibold text-[#5B21B6] ring-1 ring-[#DDD6FE]">● En vivo (simulado)</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                ["Volumen", "$48,2 M"],
                ["Neto", "$46,1 M"],
                ["Aprobación", "91,4%"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#F5F3FF] p-3">
                  <p className="text-xs text-slate-700">{k}</p>
                  <p className="text-lg font-extrabold">{v}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex h-28 items-end gap-1.5">
              {[35, 55, 42, 70, 62, 80, 58, 90, 74, 95, 68, 100, 82, 60].map((h, i) => (
                <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-[#DDD6FE] to-[#7C3AED]" style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="mt-4 space-y-2 text-sm">
              {[["Hotel Casa Palma · PSE", "+$320.000", true], ["Café Cultor · Nequi", "+$86.500", true], ["Proveedor nómina", "-$1.200.000", false]].map(([d, a, pos]) => (
                <div key={d as string} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">{d}</span>
                  <span className={(pos ? "text-[#5B21B6]" : "text-slate-700") + " font-bold"}>{a}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Features */}
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          {bullets.map((b) => (
            <div key={b.t} className="rounded-2xl bg-white p-5 ring-1 ring-[#D9D3F0] shadow-md">
              <p className="font-bold text-[#2E1065]">{b.t}</p>
              <p className="mt-1 text-sm text-slate-600">{b.d}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-2xl bg-[#7C3AED] p-6 text-white md:flex md:items-center md:justify-between">
          <div>
            <p className="text-xl font-extrabold">¿Listo para ver tu negocio en gráficos?</p>
            <p className="text-sm text-white/80">Crea tu cuenta y exploramos 12 meses de transacciones ficticias por día, semana, mes y año.</p>
          </div>
          <Link href="/register" className="mt-4 inline-block rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#5B21B6] md:mt-0">Crear mi cuenta →</Link>
        </div>
      </main>
    </div>
  );
}
