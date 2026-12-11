import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_ATTEMPTS, PROVIDER, type EventRow, type EventStore, type SubscriptionRow } from "./mp-events";

// Almacén de avisos con Supabase (service role, solo servidor). Las reglas de idempotencia viven en la
// base (supabase/migrations/…_payment_events.sql): aquí solo se llaman sus funciones.

const SUB_COLS = "id, user_id, link_id, status, amount_cop, frequency, installments, charges_paid, started_at, provider, provider_ref";

function fail(what: string, error: { message: string } | null): never {
  throw new Error(error ? `${what}: ${error.message}` : what);
}

const toSub = (r: Record<string, unknown>): SubscriptionRow => ({ ...(r as unknown as SubscriptionRow), amount_cop: Number(r.amount_cop) });

/** `getAdmin` se llama en cada operación: sin configuración (null) la operación falla, nunca antes de validar la firma. */
export function createSupabaseEventStore(getAdmin: () => SupabaseClient | null): EventStore {
  const db = (): SupabaseClient => {
    const c = getAdmin();
    if (!c) throw new Error("Supabase no está configurado en el servidor.");
    return c;
  };
  return {
    async receive(e) {
      const { data, error } = await db().rpc("lotus_receive_payment_event", {
        p_provider: PROVIDER, p_event_key: e.eventKey, p_topic: e.topic, p_action: e.action,
        p_resource_id: e.resourceId, p_request_id: e.requestId, p_payload: e.payload,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row) fail("receive", error);
      return { id: row.id as string, isNew: Boolean(row.is_new), status: row.status as string };
    },

    async claim(id) {
      const { data, error } = await db().rpc("lotus_claim_payment_event", { p_id: id });
      if (error) fail("claim", error);
      if (!data) return null;
      const { data: row, error: e2 } = await db().from("payment_events")
        .select("id, topic, resource_id, status, attempts, received_at").eq("id", id).maybeSingle();
      if (e2 || !row) fail("claim:read", e2);
      return row as EventRow;
    },

    async finish(id, o) {
      const { error } = await db().from("payment_events").update({
        status: o.status, reason: o.reason ?? null, locked_at: null,
        subscription_id: o.subscriptionId ?? null, external_reference: o.externalReference ?? null,
        processed_at: o.status === "error" ? null : new Date().toISOString(),
      }).eq("id", id);
      if (error) fail("finish", error);
    },

    async listRetryable(limit, now) {
      const stale = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
      const base = () => db().from("payment_events").select("id").lt("attempts", MAX_ATTEMPTS).order("received_at").limit(limit);
      const [errors, lost, stuck] = await Promise.all([
        base().eq("status", "error"),
        base().eq("status", "recibido").lt("received_at", stale),
        base().eq("status", "procesando").lt("locked_at", stale),
      ]);
      for (const r of [errors, lost, stuck]) if (r.error) fail("listRetryable", r.error);
      const ids = [...(errors.data ?? []), ...(lost.data ?? []), ...(stuck.data ?? [])].map((r) => r.id as string);
      return [...new Set(ids)].slice(0, limit);
    },

    async subscriptionById(id) {
      const { data, error } = await db().from("subscriptions").select(SUB_COLS).eq("id", id).maybeSingle();
      if (error) fail("subscriptionById", error);
      return data ? toSub(data) : null;
    },

    async liveSubscriptions(limit) {
      const { data, error } = await db().from("subscriptions").select(SUB_COLS)
        .eq("provider", PROVIDER).in("status", ["activa", "pendiente"]).not("provider_ref", "is", null)
        .order("next_charge_at", { ascending: true, nullsFirst: true }).limit(limit);
      if (error) fail("liveSubscriptions", error);
      return (data ?? []).map(toSub);
    },

    async knownChargeRefs(subscriptionId) {
      const { data, error } = await db().from("charges").select("provider_ref").eq("subscription_id", subscriptionId).not("provider_ref", "is", null);
      if (error) fail("knownChargeRefs", error);
      return new Set((data ?? []).map((r) => String(r.provider_ref)));
    },

    async recordCharge(a) {
      const { data, error } = await db().rpc("lotus_record_provider_charge", {
        p_subscription_id: a.subscriptionId, p_provider_ref: a.providerRef, p_status: a.status,
        p_fee_cop: a.feeCop, p_withholding_cop: a.withholdingCop, p_paid_at: a.paidAt, p_next_charge_at: a.nextChargeAt,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row) fail(error?.message ?? "recordCharge", error);
      // B-25: la comisión de Lotus (ya incluida en fee_cop) se guarda aparte para la línea propia del neto.
      // Complementario como setChargeDetails: un fallo no puede deshacer ni repetir el cobro ya registrado.
      if (a.lotusFeeCop > 0 && a.status === "aprobada") {
        await db().rpc("lotus_set_charge_lotus_fee", {
          p_provider: PROVIDER, p_provider_ref: a.providerRef, p_lotus_fee_cop: a.lotusFeeCop,
        }).then(() => undefined, () => undefined);
      }
      return { chargeId: row.out_charge_id as string, created: Boolean(row.created) };
    },

    async setChargeDetails(a) {
      const { error } = await db().rpc("lotus_set_charge_details", {
        p_provider: PROVIDER, p_provider_ref: a.providerRef, p_mp_net_cop: a.mpNetCop,
        p_money_release_at: a.releaseAt, p_sandbox: a.sandbox,
      });
      if (error) fail("setChargeDetails", error);
    },

    async syncState(subscriptionId, state, nextChargeAt) {
      const { data, error } = await db().rpc("lotus_sync_subscription_state", {
        p_subscription_id: subscriptionId, p_state: state, p_next_charge_at: nextChargeAt,
      });
      if (error) fail("syncState", error);
      return Boolean(data);
    },
  };
}
