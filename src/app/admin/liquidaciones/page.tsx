import { AdminPayoutForm } from "@/components/payouts/AdminPayoutForm";
import { accountTypeLabel, maskedAccount } from "@/lib/payouts/bank";
import { effectiveReleaseDays } from "@/lib/payouts/plan";
import { requireAdminOr404 } from "@/lib/payouts/server";
import { cop } from "@/lib/format";

export const metadata = { title: "Liquidaciones — Lotus", robots: { index: false, follow: false } };
// Datos por solicitud: nunca se sirven desde caché.
export const dynamic = "force-dynamic";

interface Row { user_id: string; total_cop: number; available_cop: number; in_transit_cop: number }

export default async function AdminPayoutsPage() {
  const { admin } = await requireAdminOr404(); // sin sesión o sin permiso: 404
  let rows: Row[] = [];
  const names = new Map<string, string>();
  const accounts = new Map<string, { bank_name: string; account_type: string; account_last4: string }>();
  let failed = !admin;

  if (admin) {
    const { data, error } = await admin.rpc("lotus_payable_merchants", { p_release_days: effectiveReleaseDays() });
    if (error) failed = true;
    rows = ((data ?? []) as Row[]).map((r) => ({
      user_id: r.user_id, total_cop: Number(r.total_cop), available_cop: Number(r.available_cop), in_transit_cop: Number(r.in_transit_cop),
    }));
    const ids = rows.map((r) => r.user_id);
    if (ids.length) {
      const [{ data: profiles }, { data: accts }] = await Promise.all([
        admin.from("profiles").select("id, first_name, last_name, business_name").in("id", ids),
        // Solo columnas no sensibles, también aquí: el panel no necesita el número completo en la beta simulada.
        admin.from("merchant_payout_accounts").select("user_id, bank_name, account_type, account_last4").in("user_id", ids),
      ]);
      for (const p of profiles ?? []) names.set(p.id, p.business_name || [p.first_name, p.last_name].filter(Boolean).join(" ") || "Comercio");
      for (const a of accts ?? []) accounts.set(a.user_id, a);
    }
  }

  return (
    <div className="min-h-screen bg-[#ECE9F7] text-[#131022]">
      <header className="bg-[#5B21B6] px-4 py-4 text-white md:px-6">
        <p className="text-xs text-white/70">Lotus · Administración</p>
        <h1 className="text-xl font-extrabold">Liquidaciones</h1>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 md:px-6">
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Beta: las transferencias son simuladas. «Marcar como transferido» solo registra la liquidación y descuenta el saldo; no mueve dinero.
        </p>
        {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100">No pudimos cargar los saldos. Revisa la configuración del servidor.</p>}
        {!failed && rows.length === 0 && (
          <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-700 ring-1 ring-[#D9D3F0]">Ningún comercio tiene saldo disponible por liquidar.</p>
        )}
        <ul className="space-y-3">
          {rows.map((r) => {
            const name = names.get(r.user_id) ?? "Comercio";
            const acct = accounts.get(r.user_id);
            return (
              <li key={r.user_id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-extrabold">{name}</p>
                    <p className="text-sm text-slate-700">
                      {acct ? <>{acct.bank_name} · {accountTypeLabel(acct.account_type)} · <span className="tabular-nums">{maskedAccount(acct.account_last4)}</span></> : "Sin datos de liquidación registrados"}
                    </p>
                  </div>
                  <dl className="text-right text-sm">
                    <dt className="text-xs font-semibold text-slate-700">Disponible</dt>
                    <dd className="whitespace-nowrap text-lg font-extrabold tabular-nums text-[#5B21B6]">{cop(r.available_cop)}</dd>
                    <dd className="whitespace-nowrap text-xs text-slate-600">En camino {cop(r.in_transit_cop)}</dd>
                  </dl>
                </div>
                <AdminPayoutForm key={`${r.user_id}:${r.available_cop}`} merchantId={r.user_id} attemptId={crypto.randomUUID()} availableCop={r.available_cop} label={name} />
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
