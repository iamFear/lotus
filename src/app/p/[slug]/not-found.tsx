import Link from "next/link";

export default function LinkNotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#ECE9F7] p-6">
      <div className="max-w-md rounded-2xl bg-white p-8 text-center shadow-md ring-1 ring-[#D9D3F0]">
        <h1 className="text-xl font-extrabold">Este link no está disponible</h1>
        <p className="mt-2 text-sm text-slate-700">Puede que se haya escrito mal o que quien lo creó lo haya archivado. Pídele que te envíe el link de nuevo.</p>
        <Link href="/" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#7C3AED] px-5 text-sm font-bold text-white">Ir a Lotus</Link>
      </div>
    </div>
  );
}
