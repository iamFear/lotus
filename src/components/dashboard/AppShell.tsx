import { Sidebar, type NavKey } from "./Sidebar";
import { MobileTopBar, type AccountUser } from "./MobileTopBar";
import { MobileBottomNav } from "./MobileBottomNav";

export type { NavKey };

/**
 * Marco de las pantallas autenticadas: barra lateral (md+), barra superior y navegación inferior
 * (móvil), y la cabecera de página. Lo usan las páginas de links y suscriptores (Server Components)
 * y el resumen (cliente, que además pasa `demo`, `user` y `onLogout`).
 */
export function AppShell({
  business, active, title, subtitle, actions, children, demo = false, user, onLogout,
}: {
  business: string;
  active: NavKey;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  demo?: boolean;
  user?: AccountUser;
  /** Solo desde componentes cliente (sesión demo local). Sin esto se usa la acción de servidor. */
  onLogout?: () => void;
}) {
  return (
    <div className="flex min-h-screen bg-[#ECE9F7] text-[#131022]">
      <Sidebar business={business} active={active} demo={demo} onLogout={onLogout} />
      <div className="min-w-0 flex-1">
        <MobileTopBar business={business} user={user} demo={demo} onLogout={onLogout} />
        <header className="flex flex-col gap-3 px-4 pt-5 md:flex-row md:flex-wrap md:items-center md:border-b md:border-slate-200 md:bg-white md:px-5 md:py-4">
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold md:text-lg">{title}</h1>
            {subtitle && <p className="mt-0.5 text-sm text-slate-700 md:text-xs">{subtitle}</p>}
          </div>
          {actions && <div className="flex w-full flex-wrap items-center gap-2 md:ml-auto md:w-auto [&>*]:min-h-11">{actions}</div>}
        </header>
        <main className="mx-auto max-w-6xl space-y-4 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 md:p-5">{children}</main>
      </div>
      <MobileBottomNav active={active} demo={demo} />
    </div>
  );
}
