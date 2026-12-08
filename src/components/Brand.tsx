import Link from "next/link";

/** Marca Lotus con enlace a la landing. `tone="light"` para fondos morados. */
export function Brand({ tone = "dark", className = "" }: { tone?: "dark" | "light"; className?: string }) {
  const light = tone === "light";
  return (
    <Link href="/" aria-label="Lotus, ir al inicio" className={`inline-flex min-h-11 items-center gap-2 ${className}`}>
      <span aria-hidden className={`grid size-9 place-items-center rounded-xl text-xl font-black ${light ? "bg-white text-[#7C3AED]" : "bg-[#7C3AED] text-white"}`}>◈</span>
      <span className={`text-lg font-extrabold tracking-tight ${light ? "text-white" : "text-[#131022]"}`}>Lotus</span>
    </Link>
  );
}

