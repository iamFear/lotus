/** Bloque de esqueleto (animación suave definida en globals.css; se detiene con prefers-reduced-motion). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/** Marco del dashboard mientras se verifica la sesión. */
export function ShellSkeleton() {
  return (
    <div role="status" className="flex min-h-screen bg-[#ECE9F7]">
      <span className="sr-only">Verificando sesión…</span>
      <aside aria-hidden="true" className="hidden w-60 shrink-0 bg-[#5B21B6] p-5 md:block">
        <div className="h-9 w-32 rounded-xl bg-white/20" />
        <div className="mt-8 space-y-2">
          {[0, 1, 2].map((i) => <div key={i} className="h-9 rounded-lg bg-white/10" />)}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div aria-hidden="true" className="pt-safe sticky top-0 border-b border-[#D9D3F0] bg-white md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-11 w-11 rounded-full" />
          </div>
        </div>
        <div aria-hidden="true" className="space-y-4 px-4 py-4 md:p-5">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-36 w-full rounded-2xl" />
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Esqueleto del contenido del resumen (KPIs, gráfico, filas). */
export function DashboardSkeleton() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Cargando movimientos…</span>
      <div aria-hidden="true" className="space-y-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
        </div>
        <Skeleton className="h-52 w-full rounded-2xl md:h-64" />
        <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-[#D9D3F0]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
