"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Inbox, Plus, Search, X } from "lucide-react";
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
import { cop, copCompact, dayKey, dayLabel, num, pct, shortDate, timeOnly } from "@/lib/format";
import { AppShell } from "@/components/dashboard/AppShell";
import { DashboardSkeleton, ShellSkeleton } from "@/components/dashboard/Skeleton";

const RANGES: { key: RangeKey; label: string; desc: string }[] = [
  { key: "dia", label: "Día", desc: "últimas 24 horas" },
  { key: "semana", label: "Semana", desc: "últimos 7 días" },
  { key: "mes", label: "Mes", desc: "últimos 30 días" },
  { key: "anio", label: "Año", desc: "últimos 12 meses" },
];

interface SessionInfo {
  name: string;
  business: string;
  email: string;
  /** true = cuenta demo local con datos ficticios; false = cuenta real de Supabase (empieza vacía). */
  demo: boolean;
}

const COLORS = ["#7C3AED", "#A78BFA", "#4C1D95", "#FFB020", "#38BDF8"];
const CARD = "rounded-2xl bg-white ring-1 ring-[#D9D3F0] shadow-sm";
const STATUS_PILL: Record<string, string> = {
  pendiente: "bg-amber-50 text-amber-800",
  fallida: "bg-red-50 text-red-700",
  reembolso: "bg-violet-50 text-violet-800",
};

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

  if (!user) return <ShellSkeleton />;

  const groups: { key: string; label: string; rows: Transaction[] }[] = [];
  for (const t of pageRows) {
    const k = dayKey(t.date);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.rows.push(t);
    else groups.push({ key: k, label: dayLabel(t.date, now), rows: [t] });
  }
  const rangeInfo = RANGES.find((r) => r.key === range)!;
  const isEmptyAccount = !user.demo && !loading && txs.length === 0;
  const netNegative = summary.net < 0;
  const firstName = user.name.trim();

  const actions = (
    <>
      <div role="group" aria-label="Rango de tiempo" className="grid w-full grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-[#D9D3F0] md:w-72">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => changeRange(r.key)}
            aria-pressed={range === r.key}
            className={`min-h-11 rounded-lg px-2 text-sm font-semibold ${range === r.key ? "bg-[#7C3AED] text-white" : "text-slate-700 hover:bg-[#F5F3FF]"}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <div className="relative w-full md:w-64">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-600" />
        <input
          type="search"
          value={q}
          onChange={(e) => changeQuery(e.target.value)}
          placeholder="Buscar cliente, método…"
          aria-label="Buscar en transacciones"
          enterKeyHint="search"
          autoComplete="off"
          className="h-11 w-full rounded-xl border border-[#C9C2E8] bg-white pl-10 pr-11 text-base outline-none focus:border-[#7C3AED] md:text-sm"
        />
        {q && (
          <button
            type="button"
            onClick={() => changeQuery("")}
            aria-label="Limpiar búsqueda"
            className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-700"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
      </div>
    </>
  );

  return (
    <AppShell
      business={user.business}
      active="resumen"
      demo={user.demo}
      user={{ name: user.name, email: user.email }}
      onLogout={logout}
      title={`Hola${firstName ? `, ${firstName}` : ""}`}
      subtitle={`${user.business} · ${user.demo ? "datos simulados · " : ""}${rangeInfo.desc}`}
      actions={actions}
    >
      {loadError && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">{loadError}</p>
      )}

      {loading ? <DashboardSkeleton /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {/* KPI principal: Neto del periodo */}
            <section aria-label="Resumen del periodo" className={`${CARD} col-span-2 p-4 md:p-5`}>
              <p className="text-sm font-semibold text-slate-700">{user.demo ? "Neto simulado" : "Neto"} del periodo</p>
              <p className={`mt-1 whitespace-nowrap text-3xl font-extrabold tabular-nums sm:text-4xl ${netNegative ? "text-red-600" : "text-[#131022]"}`}>
                {cop(summary.net)}
              </p>
              <p className="mt-0.5 text-xs text-slate-700">{num(summary.count)} transacciones · {rangeInfo.desc}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#EEE9FB] pt-3">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold text-slate-700">Ingresos</dt>
                  <dd className="whitespace-nowrap text-base font-bold tabular-nums text-[#5B21B6] sm:text-lg">{cop(summary.inflow)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold text-slate-700">Enviado</dt>
                  <dd className="whitespace-nowrap text-base font-bold tabular-nums sm:text-lg">{cop(summary.outflow)}</dd>
                </div>
              </dl>
            </section>
            {[
              ["Ticket promedio", cop(summary.ticket), "Por cobro recibido"],
              ["Aprobación", pct(summary.approval), "Aprobadas / total"],
            ].map(([k, v, sub]) => (
              <div key={k} className={`${CARD} min-w-0 p-3 md:p-4`}>
                <p className="text-xs font-semibold text-slate-700">{k}</p>
                <p className="mt-1 whitespace-nowrap text-base font-extrabold tabular-nums md:text-xl">{v}</p>
                <p className="text-xs text-slate-600">{sub}</p>
              </div>
            ))}
          </div>

          {isEmptyAccount ? (
            <section className={`${CARD} flex flex-col items-center px-6 py-10 text-center`}>
              <div aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#F5F3FF] text-[#5B21B6]">
                <Inbox className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-extrabold">Aún no tienes movimientos</h2>
              <p className="mt-1 max-w-sm text-sm text-slate-700">
                Cuando recibas tu primer cobro aparecerá aquí con su neto explicado. Crea un link de suscripción para empezar.
              </p>
              <Link href="/dashboard/links/new" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-sm font-bold text-white hover:bg-[#5B21B6]">
                <Plus aria-hidden="true" className="h-4 w-4" /> Crear tu primer link
              </Link>
            </section>
          ) : (
            <>
              {/* Gráficos */}
              <div className="grid gap-4 lg:grid-cols-3">
                <section className={`${CARD} p-4 lg:col-span-2`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="min-w-0 font-bold">Volumen por {range === "dia" ? "hora" : range === "anio" ? "mes" : "día"}</h2>
                    <span className="shrink-0 rounded-full bg-[#F5F3FF] px-2 py-1 text-xs font-bold text-[#5B21B6]">COP</span>
                  </div>
                  <p className="text-sm tabular-nums text-slate-700">{cop(summary.inflow)} en ingresos</p>
                  <div className="mt-2 h-52 md:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#475569" }} minTickGap={32} tickMargin={8} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 12, fill: "#475569" }} tickFormatter={(v: number) => copCompact(v)} width={56} tickCount={4} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                        <Area type="monotone" dataKey="total" stroke="#7C3AED" strokeWidth={2.5} fill="#7C3AED" fillOpacity={0.18} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className={`${CARD} p-4`}>
                  <h2 className="font-bold">Por método de pago</h2>
                  <p className="text-xs text-slate-700">Incluye recibidas y enviadas</p>
                  <div className="h-40 md:h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={methods} dataKey="value" nameKey="name" innerRadius={46} outerRadius={70} paddingAngle={2}>
                          {methods.map((_, i) => (<Cell key={i} fill={COLORS[i % COLORS.length]} />))}
                        </Pie>
                        <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {methods.map((m, i) => (
                      <li key={m.name} className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                          <span className="truncate">{m.name}</span>
                          <span className="shrink-0 text-slate-700">· {m.count}</span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-bold tabular-nums">{cop(m.value)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <section className={`${CARD} p-4`}>
                <h2 className="font-bold">Recibidas vs enviadas (aprobadas)</h2>
                <div className="mt-2 h-44 md:h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { name: "Recibidas", total: summary.inflow },
                        { name: "Enviadas", total: summary.outflow },
                        { name: "Neto", total: summary.net }, // conserva el signo
                      ]}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F7" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#475569" }} tickMargin={8} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: "#475569" }} tickFormatter={(v: number) => copCompact(v)} width={56} tickCount={4} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v) => [cop(Number(v)), "Total"]} />
                      <ReferenceLine y={0} stroke="#94A3B8" />
                      <Bar dataKey="total" radius={[8, 8, 0, 0]}>
                        {["#7C3AED", "#A78BFA", netNegative ? "#DC2626" : "#4C1D95"].map((c) => (
                          <Cell key={c} fill={c} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Movimientos */}
              <section aria-labelledby="movs-title" className={`${CARD} overflow-hidden`}>
                <div className="flex items-center justify-between gap-2 p-4">
                  <h2 id="movs-title" className="font-bold">Movimientos</h2>
                  <p className="text-xs text-slate-700">{num(searched.length)} en vista {rangeInfo.label.toLowerCase()}</p>
                </div>

                {/* Móvil: filas tipo app de pagos */}
                <div className="border-t border-[#EEE9FB] md:hidden">
                  {groups.map((g) => (
                    <section key={g.key} aria-label={g.label}>
                      <h3 className="bg-[#F5F3FF] px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-[#5B21B6]">{g.label}</h3>
                      <ul className="divide-y divide-[#EEE9FB]">
                  {g.rows.map((t) => {
                    const incoming = t.type === "recibida";
                    return (
                      <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                        <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${incoming ? "bg-[#EDE9FE] text-[#5B21B6]" : "bg-slate-100 text-slate-700"}`}>
                          {incoming ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold">{t.customer}</p>
                          <p className="truncate text-sm text-slate-700">{t.description}</p>
                          <p className="truncate text-xs text-slate-600">{t.method} · {timeOnly(t.date)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`whitespace-nowrap font-bold tabular-nums ${incoming ? "text-[#131022]" : "text-slate-700"}`}>
                            <span className="sr-only">{incoming ? "Recibida: " : "Enviada: "}</span>{incoming ? "+" : "−"}{cop(t.amount)}
                          </p>
                          <div className="mt-1 flex flex-wrap justify-end gap-1">
                            {t.status !== "aprobada" && (
                              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_PILL[t.status] ?? "bg-slate-100 text-slate-700"}`}>{t.status}</span>
                            )}
                            {t.source === "mock" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">prueba</span>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                      </ul>
                    </section>
                  ))}
                  {pageRows.length === 0 && (
                    <p className="px-4 py-10 text-center text-sm text-slate-700">Sin resultados para este filtro.</p>
                  )}
                </div>

                {/* Escritorio: tabla */}
                <div className="nice-scroll hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-left text-xs uppercase text-slate-700">
                        <th scope="col" className="px-4 py-2">Fecha</th>
                        <th scope="col" className="px-4 py-2">Cliente / concepto</th>
                        <th scope="col" className="px-4 py-2">Método</th>
                        <th scope="col" className="px-4 py-2">Tipo</th>
                        <th scope="col" className="px-4 py-2">Estado</th>
                        <th scope="col" className="px-4 py-2 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((t) => (
                        <tr key={t.id} className="border-t border-slate-100">
                          <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">{shortDate(t.date)}</td>
                          <td className="px-4 py-2.5"><span className="font-semibold">{t.customer}</span><span className="text-slate-700"> · {t.description}</span>{t.source === "mock" && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">prueba</span>}</td>
                          <td className="px-4 py-2.5"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{t.method}</span></td>
                          <td className="px-4 py-2.5">{t.type === "recibida" ? <span className="font-bold text-[#5B21B6]">+ recibida</span> : <span className="text-slate-700">− enviada</span>}</td>
                          <td className="px-4 py-2.5">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${t.status === "aprobada" ? "bg-[#F5F3FF] text-[#5B21B6]" : STATUS_PILL[t.status] ?? "bg-slate-100 text-slate-700"}`}>{t.status}</span>
                          </td>
                          <td className={`whitespace-nowrap px-4 py-2.5 text-right font-bold tabular-nums ${t.type === "recibida" ? "text-[#131022]" : "text-slate-700"}`}>
                            {t.type === "recibida" ? "+" : "−"}{cop(t.amount)}
                          </td>
                        </tr>
                      ))}
                      {pageRows.length === 0 && (
                        <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-700">Sin resultados para este filtro.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <nav aria-label="Paginación de movimientos" className="flex items-center justify-between gap-2 border-t border-[#EEE9FB] p-3">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#C9C2E8] px-3 text-sm font-semibold text-[#5B21B6] disabled:opacity-40">
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" /> Anterior
                  </button>
                  <p className="text-center text-sm tabular-nums text-slate-700" aria-live="polite">Página {page} de {totalPages}</p>
                  <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#C9C2E8] px-3 text-sm font-semibold text-[#5B21B6] disabled:opacity-40">
                    Siguiente <ChevronRight aria-hidden="true" className="h-4 w-4" />
                  </button>
                </nav>
              </section>
            </>
          )}
        </>
      )}
    </AppShell>
  );
}
