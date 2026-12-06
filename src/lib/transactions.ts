import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transaction } from "./demo";

const PAGE = 1000; // máximo por petición de PostgREST
const MAX_PAGES = 100; // tope de seguridad: 100.000 filas

interface Row {
  id: string;
  occurred_at: string;
  amount_cop: number;
  method: Transaction["method"];
  status: Transaction["status"];
  direction: Transaction["type"];
  customer: string | null;
  description: string | null;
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
  // El rango máximo del dashboard es 365 días (metrics.ts): no se descarga historia más antigua.
  const since = new Date(Date.now() - 366 * 24 * 3_600_000).toISOString();
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await sb
      .from("transactions")
      .select("id, occurred_at, amount_cop, method, status, direction, customer, description")
      .eq("user_id", userId)
      .gte("occurred_at", since)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false }) // desempate estable entre páginas
      .range(page * PAGE, page * PAGE + PAGE - 1)
      .overrideTypes<Row[], { merge: false }>();
    if (error) return { txs: [], error: "No pudimos cargar tus movimientos. Intenta de nuevo." };
    for (const r of data) {
      txs.push({
        id: r.id,
        date: r.occurred_at,
        amount: r.amount_cop,
        method: r.method,
        status: r.status,
        type: r.direction,
        customer: r.customer ?? "",
        description: r.description ?? "",
      });
    }
    if (data.length < PAGE) return { txs };
  }
  return { txs: [], error: "Hay más movimientos de los que podemos mostrar a la vez." };
}
