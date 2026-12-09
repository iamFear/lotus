import { AppShell } from "@/components/dashboard/AppShell";
import { BalanceCard } from "@/components/payouts/BalanceCard";
import { SettlementForm } from "@/components/payouts/SettlementForm";
import { requireMerchant } from "@/lib/links/server";
import { accountTypeLabel, maskedAccount } from "@/lib/payouts/bank";
import { effectiveReleaseDays } from "@/lib/payouts/plan";
import { loadBalance, loadPayoutAccount, loadPayouts } from "@/lib/payouts/server";
import { cop, shortDate } from "@/lib/format";

export const metadata = { title: "Ajustes y saldo — Lotus" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ falta?: string }> }) {
  const { business, sb, userId } = await requireMerchant();
  const { falta } = await searchParams;
  const [account, balance, payouts] = await Promise.all([loadPayoutAccount(sb), loadBalance(sb, userId), loadPayouts(sb)]);

  return (
    <AppShell business={business} active="ajustes" title="Ajustes y saldo" subtitle="Cuánto te debe Lotus y dónde te enviamos tu dinero.">
      {falta === "liquidacion" && !account && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Para activar links primero registra tus datos de liquidación abajo.
        </p>
      )}

      {balance ? <BalanceCard balance={balance} releaseDays={effectiveReleaseDays()} /> : (
        <p className="rounded-2xl bg-white p-4 text-sm text-slate-700 ring-1 ring-[#D9D3F0]">No pudimos cargar tu saldo. Inténtalo de nuevo en un momento.</p>
      )}

      <section aria-labelledby="liq-title" className="space-y-3">
        <h2 id="liq-title" className="font-bold">Datos de liquidación</h2>
        {account && (
          <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-[#D9D3F0]">
            <p className="font-bold">{account.holder_name}</p>
            <p className="mt-1 text-slate-700">{account.bank_name} · {accountTypeLabel(account.account_type)} · <span className="tabular-nums">{maskedAccount(account.account_last4)}</span></p>
            <p className="mt-1 text-xs text-slate-600">Para cambiarla, vuelve a escribir los datos completos abajo.</p>
          </div>
        )}
        <SettlementForm initial={account ? { holderName: account.holder_name, documentType: account.document_type, bankName: account.bank_name, accountType: account.account_type } : undefined} />
      </section>

      <section aria-labelledby="hist-title" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#D9D3F0] sm:p-5">
        <h2 id="hist-title" className="font-bold">Historial de liquidaciones</h2>
        {payouts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">Aún no te hemos transferido nada. Cuando lo hagamos, aparecerá aquí con su referencia.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0"><p className="break-words font-semibold">{p.reference}</p><p className="text-xs text-slate-600">{shortDate(p.created_at)}</p></div>
                <p className="whitespace-nowrap font-bold tabular-nums">{cop(p.amount_cop)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
