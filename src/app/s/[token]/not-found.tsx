import Link from "next/link";
import { SearchX } from "lucide-react";

export default function SubscriptionNotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-[#ECE9F7] px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-md ring-1 ring-[#D9D3F0] sm:p-8">
        <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-[#F5F3FF] text-[#7C3AED]"><SearchX className="size-7" /></span>
        <h1 className="mt-4 text-xl font-extrabold">No encontramos tu suscripción</h1>
        <p className="mt-2 text-sm text-slate-700">El enlace puede estar incompleto. Usa el link exacto que se mostró al suscribirte o escríbele a quien te cobra.</p>
        <Link href="/" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-[#7C3AED] px-6 text-base font-bold text-white hover:bg-[#6D28D9]">Ir a Lotus</Link>
      </div>
    </div>
  );
}
