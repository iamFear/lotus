"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, PieChart, Pie, Cell, ReferenceLine,
} from "recharts";
import {
  Transaction, RangeKey,
  getSessionUser, logoutLocal, loadDemoTransactions,
} from "@/lib/demo";
import { filterByRange, summarize, groupForChart, byMethod } from "@/lib/metrics";
import { loadRemoteTransactions } from "@/lib/transactions";
import { getSupabaseBrowser } from "@/lib/supabaseClient";
import { signOutAction } from "@/app/auth/actions";
import { cop, num, pct, shortDate } from "@/lib/format";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "dia", label: "Día" },
  { key: "semana", label: "Semana" },
  { key: "mes", label: "Mes" },
  { key: "anio", label: "Año" },
];

interface SessionInfo {
  name: string;
  business: string;
  email: string;
  /** true = cuenta demo local con datos ficticios; false = cuenta real de Supabase (empieza vacía). */
  demo: boolean;
}

const COLORS = ["#7C3AED", "#A78BFA", "#4C1D95", "#FFB020", "#38BDF8"];

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionInfo | null>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [range, setRange] = useState<RangeKey>("mes");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  // Un único corte `ahora` por cálculo: KPIs, gráficos y tabla usan el mismo (A-06).
  const [now, setNow] = useState(() => new Date());
  const perPage = 12;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // 1) Sesión real de Supabase (se valida contra el servidor de Auth, no solo la cookie).
      const sb = getSupabaseBrowser();
      if (sb) {
        const { data } = await sb.auth.getUser();
        if (cancelled) return;
        if (data.user) {
          const { data: p } = await sb
            .from("profiles")
            .select("first_name, business_name, email")
            .eq("id", data.user.id)
            .maybeSingle();
          if (cancelled) return;
          setUser({
            name: p?.first_name ?? "",
            business: p?.business_name || "Mi negocio",
            email: p?.email ?? data.user.email ?? "",
            demo: false,
          });
          const res = await loadRemoteTransactions(sb, data.user.id);
          if (cancelled) return;
          setTxs(res.txs); // cuentas nuevas: vacías (sin datos sintéticos)
          setLoadError(res.error ?? "");
          setNow(new Date());
          setLoading(false);
          return;
        }
      }
      // 2) Cuenta demo local, solo si se pidió explícitamente desde el login.
      const u = getSessionUser();
      if (!u) { router.push("/login"); return; }
      setUser({ name: u.name, business: u.business, email: u.email, demo: true });
      setTxs(loadDemoTransactions(u)); // se regenera si quedó viejo (A-05)
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [router]);

  async function logout() {
    logoutLocal(); // limpia también una sesión demo olvidada en este navegador
    if (user?.demo) { router.push("/"); return; }
    await signOutAction();
  }

  function changeRange(r: RangeKey) { setRange(r); setNow(new Date()); setPage(1); }
  function changeQuery(v: string) { setQ(v); setPage(1); }

  const filtered = useMemo(() => filterByRange(txs, range, now), [txs, range, now]);
  const summary = useMemo(() => summarize(filtered), [filtered]);
  const chartData = useMemo(() => groupForChart(filtered, range, now), [filtered, range, now]);
  const methods = useMemo(() => byMethod(filtered), [filtered]);

  const searched = useMemo(() => {
    const s = q.trim().toLowerCase();
    // `txs` ya viene ordenado (más reciente primero) desde la carga: no se reordena en cada tecla.
    if (!s) return filtered;
    return filtered.filter((t) =>
      [t.customer, t.description, t.method, t.status, String(t.amount)].join(" ").toLowerCase().includes(s)
    );
  }, [filtered, q]);

  const totalPages = Math.max(1, Math.ceil(searched.length / perPage));
  const pageRows = searched.slice((page - 1) * perPage, page * perPage);

  if (!user) return <div className="grid min-h-screen place-items-center text-sm text-slate-700">Verificando sesión…</div>;

  return (
    <div className="flex min-h-screen bg-[#ECE9F7] text-[#131022]">
      {/* Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col bg-[#5B21B6] p-5 text-white md:flex">
        <div className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-white text-xl font-black text-[#7C3AED]">◈</div>
          <div>
            <p className="font-extrabold leading-none">Lotus</p>
            <p className="text-xs text-white/50">{user.business}</p>
          </div>
        </div>
        <nav className="mt-8 space-y-1 text-sm">
          {["Resumen", "Pagos", "Links de pago", "Clientes", "Payouts", "Ajustes"].map((item, i) => (
            <p key={item} className={`rounded-lg px-3 py-2 ${i === 0 ? "bg-white/10 font-bold" : "text-white/85 hover:bg-white/5"}`}>{item}{i === 0 ? "" : " · pronto"}</p>
          ))}
        </nav>
        <div className="mt-auto rounded-xl bg-white/5 p-3 text-xs text-white/85 ring-1 ring-white/10">
          <p className="font-bold text-white">{user.demo ? "Modo simulado" : "Beta"}</p>
          <p className="mt-1">{user.demo ? "Valores ficticios. Sin cargos reales." : "Cuenta real. Aún sin cobros ni cargos reales."}</p>
        </div>
        <button
          onClick={logout}
          className="mt-3 rounded-xl border border-white/15 py-2 text-sm text-white/90 hover:text-white"
        >
          Cerrar sesión
        </button>
      </aside>

      {/* Main */}
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="md:hidden flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#7C3AED] font-black text-white">◈</div>
            <span className="font-extrabold">Lotus</span>
            <button
              type="button"
              onClick={logout}
              aria-label="Cerrar sesión"
              className="ml-2 rounded-lg border border-[#C9C2E8] px-3 py-1.5 text-xs font-semibold text-[#5B21B6]"
            >
              Salir
            </button>
          </div>
          <div>
            <h1 className="text-lg font-extrabold">Hola{user.name ? `, ${user.name}` : ""} 👋</h1>
            <p className="text-xs text-slate-700">{user.business} · {user.email} · {user.demo ? "últimos 12 meses simulados" : loading ? "cargando…" : txs.length ? `${num(txs.length)} movimientos` : "cuenta nueva, sin movimientos todavía"}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 md:ml-auto md:w-auto">
            <input
              value={q} onChange={(e) => changeQuery(e.target.value)}
              placeholder="Buscar cliente, método…"
              aria-label="Buscar en transacciones"
              className="min-w-0 flex-1 rounded-xl border border-[#C9C2E8] px-3 py-2 text-sm outline-none focus:border-[#7C3AED] md:w-52 md:flex-none"
            />
            <div className="flex rounded-xl bg-slate-100 p-1">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => changeRange(r.key)}
                  aria-pressed={range === r.key}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${range === r.key ? "bg-[#7C3AED] text-white" : "text-slate-700"}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-4 p-5">
          {loading && <p role="status" className="rounded-xl bg-[#F5F3FF] p-3 text-sm text-[#5B21B6]">Cargando movimientos…</p>}
          {loadError && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{loadError}</p>
          )}
          {/* KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Ingresos (aprobados)", cop(summary.inflow), "Recibidas"],
              ["Enviado / costos", cop(summary.outflow), "Nómina, proveedores"],
              [user.demo ? "Neto simulado" : "Neto", cop(summary.net), `${num(summary.count)} transacciones`],
              ["Ticket prom. + aprobación", `${cop(summary.ticket)} · ${pct(summary.approval)}`, "Rango seleccionado"],
            ].map(([k, v, s]) => (
              <div key={k as string} className="rounded-2xl bg-white p-4 ring-1 ring-[#D9D3F0] shadow-sm">
                <p className="text-xs font-semibold text-slate-700">{k}</p>
                <p className="mt-1 text-xl font-extrabold">{v}</p>
                <p className="text-xs text-slate-600">{s}</p>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-[#D9D3F0] shadow-sm lg:col-span-2">
              <div className="flex items-center justify-between">
                <p className="font-bold">Volumen por {range === "dia" ? "hora" : range === "anio" ? "mes" : "día"} · {cop(summary.inflow)}</p>
                <span className="rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-bold text-[#5B21B6]">COP</span>
              </div>
              <div className="mt-2 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : `${Math.round(v/1000)}k`} width={52} />
                    <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                    <Area type="monotone" dataKey="total" stroke="#7C3AED" strokeWidth={2.5} fill="#7C3AED" fillOpacity={0.18} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white p-4 ring-1 ring-[#D9D3F0] shadow-sm">
              <p className="font-bold">Por método de pago</p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={methods} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2}>
                      {methods.map((_, i) => (<Cell key={i} fill={COLORS[i % COLORS.length]} />))}
                    </Pie>
                    <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {methods.map((m, i) => (
                  <div key={m.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{m.name} <span className="text-slate-600">· {m.count}</span></span>
                    <span className="font-bold">{cop(m.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Barras enviadas vs recibidas */}
          <div className="rounded-2xl bg-white p-4 ring-1 ring-[#D9D3F0] shadow-sm">
            <p className="font-bold">Recibidas vs enviadas (aprobadas)</p>
            <div className="mt-2 h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[
                  { name: "Recibidas", total: summary.inflow },
                  { name: "Enviadas", total: summary.outflow },
                  { name: "Neto", total: summary.net }, // conserva el signo
                ]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${(v/1_000_000).toFixed(1)}M`} width={48} />
                  <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                  <ReferenceLine y={0} stroke="#94A3B8" />
                  <Bar dataKey="total" radius={[8, 8, 0, 0]}>
                    {[summary.inflow, summary.outflow, summary.net].map((v, i) => (
                      <Cell key={i} fill={i === 2 && v < 0 ? "#DC2626" : "#7C3AED"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabla */}
          <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#D9D3F0] shadow-sm">
            <div className="flex items-center justify-between p-4">
              <p className="font-bold">Transacciones · {num(searched.length)} en vista {RANGES.find((r) => r.key === range)?.label.toLowerCase()}</p>
              <p className="text-xs text-slate-600">Página {page}/{totalPages}</p>
            </div>
            <div className="nice-scroll overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase text-slate-700">
                    <th className="px-4 py-2">Fecha</th>
                    <th className="px-4 py-2">Cliente / concepto</th>
                    <th className="px-4 py-2">Método</th>
                    <th className="px-4 py-2">Tipo</th>
                    <th className="px-4 py-2">Estado</th>
                    <th className="px-4 py-2 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((t) => (
                    <tr key={t.id} className="border-t border-slate-100">
                      <td className="px-4 py-2.5 text-slate-700">{shortDate(t.date)}</td>
                      <td className="px-4 py-2.5"><span className="font-semibold">{t.customer}</span><span className="text-slate-600"> · {t.description}</span></td>
                      <td className="px-4 py-2.5"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{t.method}</span></td>
                      <td className="px-4 py-2.5">{t.type === "recibida" ? <span className="text-[#5B21B6] font-bold">+ recibida</span> : <span className="text-slate-600">− enviada</span>}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          t.status === "aprobada" ? "bg-[#F5F3FF] text-[#5B21B6]"
                          : t.status === "pendiente" ? "bg-amber-50 text-amber-700"
                          : t.status === "reembolso" ? "bg-violet-50 text-violet-700"
                          : "bg-red-50 text-red-600"
                        }`}>{t.status}</span>
                      </td>
                      <td className={`px-4 py-2.5 text-right font-bold ${t.type === "recibida" ? "text-[#131022]" : "text-slate-700"}`}>
                        {t.type === "recibida" ? "+" : "−"}{cop(t.amount)}
                      </td>
                    </tr>
                  ))}
                  {pageRows.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-600">{!user.demo && txs.length === 0 ? "Aún no tienes movimientos. Aparecerán aquí cuando recibas tu primer cobro." : "Sin resultados para este filtro."}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 p-3">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-[#C9C2E8] px-3 py-1.5 text-sm disabled:opacity-40">← Anterior</button>
              <Link href="/" className="text-xs text-slate-600 underline">← Volver al inicio</Link>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-[#C9C2E8] px-3 py-1.5 text-sm disabled:opacity-40">Siguiente →</button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
