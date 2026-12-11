import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transaction } from "./demo";

const BASE_COLUMNS = "id, occurred_at, amount_cop, method, status, direction, customer, description";
// B-25: el desglose del cobro (comisión, retenciones, disponibilidad, sandbox) vive en `charges`; los
// reembolsos y contracargos son filas de `transactions` ligadas al cobro por `parent_id`.
const SOURCE_COLUMNS = `${BASE_COLUMNS}, source`;
const NET_COLUMNS = `${SOURCE_COLUMNS}, kind, parent_id, charge:charges(fee_cop, lotus_fee_cop, withholding_cop, mp_net_cop, money_release_at, sandbox)`;
const NET_COLUMNS_NO_LOTUS = `${SOURCE_COLUMNS}, kind, parent_id, charge:charges(fee_cop, withholding_cop, mp_net_cop, money_release_at, sandbox)`;
const PAGE = 1000; // máximo por petición de PostgREST
const MAX_PAGES = 100; // tope de seguridad: 100.000 filas

export interface Row {
  id: string;
  occurred_at: string;
  amount_cop: number;
  method: Transaction["method"];
  status: Transaction["status"];
  direction: Transaction["type"];
  customer: string | null;
  description: string | null;
  source?: Transaction["source"];
  kind?: Transaction["kind"];
  parent_id?: string | null;
  charge?: {
    fee_cop: number | string;
    lotus_fee_cop?: number | string | null;
    withholding_cop: number | string;
    mp_net_cop: number | string | null;
    money_release_at: string | null;
    sandbox: boolean;
  } | null;
}

/** Fila de Postgres → movimiento del dashboard. Sin `charge` (reversos, cuentas sin MP-05) no hay desglose. */
export function toTransaction(r: Row): Transaction {
  const c = r.charge ?? null;
  return {
    id: r.id,
    date: r.occurred_at,
    amount: Number(r.amount_cop),
    method: r.method,
    status: r.status,
    type: r.direction,
    customer: r.customer ?? "",
    description: r.description ?? "",
    source: r.source,
    kind: r.kind ?? "cobro",
    parentId: r.parent_id ?? undefined,
    ...(c ? {
      fee: Number(c.fee_cop),
      lotusFee: c.lotus_fee_cop ? Number(c.lotus_fee_cop) : 0,
      withholding: Number(c.withholding_cop),
      mpNet: c.mp_net_cop === null ? null : Number(c.mp_net_cop),
      releaseAt: c.money_release_at,
      sandbox: c.sandbox || r.source === "mock",
    } : r.source === "mock" ? { sandbox: true } : {}),
  };
}

/** Un reverso hereda «sandbox» de su cobro original (la base no lo guarda en el reverso). */
export function inheritSandbox(txs: Transaction[]): Transaction[] {
  const byId = new Map(txs.map((t) => [t.id, t]));
  return txs.map((t) => (t.parentId && byId.get(t.parentId)?.sandbox ? { ...t, sandbox: true } : t));
}

/**
 * Lee los movimientos del último año del usuario (paginando de a 1.000) bajo RLS. El filtro por user_id es
 * redundante con la política; se deja como defensa en profundidad. Mapeo: occurred_at→date,
 * amount_cop→amount, direction→type.
 */
export async function loadRemoteTransactions(
  sb: SupabaseClient,
  userId: string
): Promise<{ txs: Transaction[]; error?: string }> {
  const txs: Transaction[] = [];
  // `source` y el desglose (MP-05) llegan con migraciones. Si el código se despliega antes que la
  // migración (columna o relación inexistente) se baja un nivel en vez de dejar el dashboard vacío.
  const since = new Date(Date.now() - 366 * 24 * 3_600_000).toISOString();
  const tiers = [NET_COLUMNS, NET_COLUMNS_NO_LOTUS, SOURCE_COLUMNS, BASE_COLUMNS];
  let tier = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await sb
      .from("transactions")
      .select(tiers[tier])
      .eq("user_id", userId)
      .gte("occurred_at", since) // el rango máximo del dashboard es 365 días: no se baja más historia
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false }) // desempate estable entre páginas
      .range(page * PAGE, page * PAGE + PAGE - 1)
      .overrideTypes<Row[], { merge: false }>();
    if (error && (error.code === "42703" || error.code?.startsWith("PGRST")) && tier < tiers.length - 1) {
      tier++;
      page--; // reintenta esta misma página con menos columnas
      continue;
    }
    if (error) return { txs: [], error: "No pudimos cargar tus movimientos. Intenta de nuevo." };
    for (const r of data ?? []) txs.push(toTransaction(r));
    if ((data?.length ?? 0) < PAGE) return { txs: inheritSandbox(txs) };
  }
  return { txs: [], error: "Hay más movimientos de los que podemos mostrar a la vez." };
}
