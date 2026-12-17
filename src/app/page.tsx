import Link from "next/link";
import {
  ArrowRight, BarChart3, CalendarClock, Code2, Percent, QrCode, Repeat, UserCheck,
  type LucideIcon,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import { LegalLinks } from "@/components/legal/LegalLinks";

const plannedMethods = ["Tarjeta", "PSE", "Nequi", "Bre-B", "Daviplata", "Efecty"];

const features: { t: string; d: string; Icon: LucideIcon; soon?: boolean }[] = [
  { t: "Links de cobro recurrente", d: "Crea una suscripción con valor, frecuencia y número de cobros, y compártela por WhatsApp. Checkout de prueba disponible.", Icon: Repeat },
  { t: "Dashboard que explica tu negocio", d: "Ingresos, enviado y neto por día, semana, mes y año. Ticket promedio y aprobación.", Icon: BarChart3 },
  { t: "Autogestión del suscriptor", d: "Tu cliente ve su calendario de cuotas y cancela cuando quiera, sin escribirte.", Icon: UserCheck },
  { t: "Conciliación de IVA y retenciones", d: "Separar comisión, IVA 19 % y retenciones para explicar tu neto real.", Icon: Percent, soon: true },
  { t: "QR de cobro", d: "El mismo link como código QR para cobrar en mostrador o en una factura.", Icon: QrCode, soon: true },
  { t: "API, webhooks y SDK", d: "Checkout y eventos firmados para integrar Lotus con tu tienda o tu software.", Icon: Code2, soon: true },
];

const previewRows: [string, string, boolean][] = [
  ["Hotel Casa Palma · Suscripción", "+$320.000", true],
  ["Café Cultor · Plan mensual", "+$86.500", true],
  ["Proveedor nómina", "-$1.200.000", false],
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#ECE9F7] text-[#131022]">
      {/* Nav */}
      <header className="sticky top-0 z-30 border-b border-[#D9D3F0]/60 bg-[#ECE9F7]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-2">
            <Brand />
            <span className="hidden rounded-full bg-[#F5F3FF] px-2 py-0.5 text-xs font-semibold text-[#5B21B6] ring-1 ring-[#DDD6FE] sm:inline">Beta · Colombia</span>
          </div>
          <nav aria-label="Principal" className="flex items-center gap-1 sm:gap-2">
            <Link href="/login" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-slate-700 hover:text-[#5B21B6]">Entrar</Link>
            <Link href="/register" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg bg-[#7C3AED] px-4 text-sm font-semibold text-white hover:bg-[#6D28D9]">Crear cuenta</Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-8 sm:px-6 md:pt-10">
        <div className="grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <p className="mb-4 inline-block rounded-full bg-[#F5F3FF] px-3 py-1 text-xs font-semibold text-[#5B21B6] ring-1 ring-[#DDD6FE]">
              Beta · Cobros recurrentes en COP
            </p>
            <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">
              Cobra en Colombia<br />sin enredos<span className="text-[#7C3AED]">.</span>
            </h1>
            <p className="mt-4 max-w-md text-base text-slate-700">
              Links de cobro recurrente, checkout y un dashboard que explica cuánto recibiste, cuánto enviaste y qué explica tu neto.
              Sin pagos reales en esta fase.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href="/register" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-6 text-base font-bold text-white hover:bg-[#6D28D9]">
                Empezar gratis <ArrowRight aria-hidden className="size-4" />
              </Link>
              <Link href="/login" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#C9C2E8] bg-white/60 px-6 text-base font-semibold text-[#5B21B6] hover:bg-[#F5F3FF]">Ver demo</Link>
            </div>
            <p className="mt-4 text-sm text-slate-700">
              ¿Quieres mirar primero? Prueba la demo con datos ficticios desde «Entrar», sin registrarte.
            </p>
            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">Métodos planeados</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {plannedMethods.map((m) => (
                  <li key={m} className="rounded-full bg-white/70 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-[#D9D3F0]">{m}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Mock dashboard preview */}
          <div aria-hidden="true" className="rounded-2xl bg-white p-4 text-[#131022] shadow-md ring-1 ring-[#D9D3F0] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold">Resumen · Últimos 30 días</p>
              <span className="whitespace-nowrap rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-semibold text-[#5B21B6] ring-1 ring-[#DDD6FE]">Ejemplo ficticio</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                ["Volumen", "$48,2 M"],
                ["Neto", "$46,1 M"],
                ["Aprobación", "91,4 %"],
              ].map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-xl bg-[#F5F3FF] p-2.5 sm:p-3">
                  <p className="truncate text-xs text-slate-700">{k}</p>
                  <p className="whitespace-nowrap text-base font-extrabold tabular-nums sm:text-lg">{v}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex h-28 items-end gap-1.5">
              {[35, 55, 42, 70, 62, 80, 58, 90, 74, 95, 68, 100, 82, 60].map((h, i) => (
                <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-[#DDD6FE] to-[#7C3AED]" style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="mt-4 space-y-2 text-sm">
              {previewRows.map(([d, a, pos]) => (
                <div key={d} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="min-w-0 truncate text-slate-700">{d}</span>
                  <span className={(pos ? "text-[#5B21B6]" : "text-slate-700") + " whitespace-nowrap font-bold tabular-nums"}>{a}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Funciones */}
        <section aria-labelledby="funciones" className="mt-14">
          <h2 id="funciones" className="text-2xl font-extrabold">Lo que puedes hacer hoy y lo que viene</h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ t, d, Icon, soon }) => (
              <li key={t} className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-[#D9D3F0]">
                <div className="flex items-start justify-between gap-2">
                  <span aria-hidden className={`grid size-10 place-items-center rounded-xl ${soon ? "bg-slate-100 text-slate-700" : "bg-[#F5F3FF] text-[#7C3AED]"}`}>
                    <Icon className="size-5" />
                  </span>
                  {soon ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                      <CalendarClock aria-hidden className="size-3.5" /> Próximamente
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">Disponible (beta)</span>
                  )}
                </div>
                <h3 className="mt-3 font-bold text-[#2E1065]">{t}</h3>
                <p className="mt-1 text-sm text-slate-700">{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-10 rounded-2xl bg-[#7C3AED] p-6 text-white md:flex md:items-center md:justify-between md:gap-6">
          <div>
            <p className="text-xl font-extrabold">¿Listo para ver tu negocio en gráficos?</p>
            <p className="mt-1 text-sm text-white/90">Crea tu cuenta o explora la demo con transacciones ficticias por día, semana, mes y año.</p>
          </div>
          <Link href="/register" className="mt-4 inline-flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-xl bg-white px-6 text-base font-bold text-[#5B21B6] md:mt-0 md:w-auto">Crear mi cuenta</Link>
        </div>
      </main>

      <footer className="border-t border-[#D9D3F0] bg-white/50 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-sm text-slate-700 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Lotus · Beta: ningún cobro es real.</p>
          <LegalLinks />
          <nav aria-label="Pie de página" className="flex gap-1">
            <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium hover:text-[#5B21B6]">Entrar</Link>
            <Link href="/register" className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium hover:text-[#5B21B6]">Crear cuenta</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
