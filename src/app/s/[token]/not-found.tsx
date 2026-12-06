export default function SubscriptionNotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#ECE9F7] p-6">
      <div className="max-w-md rounded-2xl bg-white p-8 text-center shadow-md ring-1 ring-[#D9D3F0]">
        <h1 className="text-xl font-extrabold">No encontramos tu suscripción</h1>
        <p className="mt-2 text-sm text-slate-700">El enlace puede estar incompleto. Usa el link exacto que se mostró al suscribirte o escríbele a quien te cobra.</p>
      </div>
    </div>
  );
}
