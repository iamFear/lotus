import Link from "next/link";

/**
 * Enlaces a los textos legales (B-27 f). Se abren en una pestaña nueva para que nadie pierda lo que ya
 * escribió en un formulario; `noreferrer` evita mandar la URL actual (en /s/<token> lleva un secreto).
 */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Información legal" className={`flex flex-wrap items-center gap-x-4 text-sm ${className}`}>
      {[["/legal/terminos", "Términos (borrador)"], ["/legal/privacidad", "Tratamiento de datos (borrador)"]].map(([href, label]) => (
        <Link key={href} href={href} target="_blank" rel="noopener noreferrer" prefetch={false}
          className="inline-flex min-h-11 items-center font-semibold text-[#5B21B6] underline underline-offset-2">
          {label}<span className="sr-only"> (se abre en una pestaña nueva)</span>
        </Link>
      ))}
    </nav>
  );
}
