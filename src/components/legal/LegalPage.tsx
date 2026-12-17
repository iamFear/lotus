import Link from "next/link";
import { Brand } from "@/components/Brand";

/** Dato que todavía no está decidido: se muestra a propósito, no se inventa. */
export function Pendiente({ children = "por definir" }: { children?: React.ReactNode }) {
  return <mark className="rounded bg-amber-100 px-1 font-semibold text-amber-900">[{children}]</mark>;
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-extrabold text-[#2E1065]">{title}</h2>
      <div className="mt-2 space-y-2 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

export function LegalPage({
  title, other, children,
}: { title: string; other: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#ECE9F7] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 text-[#131022] sm:py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Brand />
        <div role="note" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-extrabold">Borrador sujeto a revisión legal</p>
          <p className="mt-1">Lotus está en beta de pruebas: no se mueve dinero real. Este texto todavía no ha sido revisado por un abogado y puede cambiar.</p>
        </div>
        <main className="break-words rounded-2xl bg-white p-5 text-sm leading-relaxed text-slate-700 shadow-md ring-1 ring-[#D9D3F0] sm:p-8">
          <h1 className="text-2xl font-extrabold text-[#131022]">{title}</h1>
          <p className="mt-1">Versión de borrador. Fecha de entrada en vigencia: <Pendiente /></p>
          {children}
        </main>
        <nav aria-label="Otras páginas" className="flex flex-wrap gap-x-4 text-sm">
          <Link href={other.href} className="inline-flex min-h-11 items-center font-semibold text-[#5B21B6] underline underline-offset-2">{other.label}</Link>
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-[#5B21B6] underline underline-offset-2">Ir al inicio</Link>
        </nav>
      </div>
    </div>
  );
}
