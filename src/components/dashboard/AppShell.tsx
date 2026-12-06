import { MobileNav, Sidebar, type NavKey } from "./Sidebar";
import { signOutAction } from "@/app/auth/actions";

/** Marco de las pantallas autenticadas que son Server Components (links, suscriptores). */
export function AppShell({
  business, active, title, subtitle, actions, children,
}: {
  business: string;
  active: NavKey;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-[#ECE9F7] text-[#131022]">
      <Sidebar business={business} active={active} demo={false} />
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2 md:hidden">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#7C3AED] font-black text-white">◈</div>
            <span className="font-extrabold">Lotus</span>
            <form action={signOutAction}>
              <button aria-label="Cerrar sesión" className="ml-2 min-h-11 rounded-lg border border-[#C9C2E8] px-3 text-xs font-semibold text-[#5B21B6]">Salir</button>
            </form>
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold">{title}</h1>
            {subtitle && <p className="text-xs text-slate-700">{subtitle}</p>}
          </div>
          {actions && <div className="flex w-full flex-wrap items-center gap-2 md:ml-auto md:w-auto">{actions}</div>}
        </header>
        <MobileNav active={active} demo={false} />
        <main className="mx-auto max-w-6xl space-y-4 p-5">{children}</main>
      </div>
    </div>
  );
}
