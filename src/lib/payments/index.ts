import { mockProvider } from "./mock.ts";
import type { PaymentProvider, ProviderId } from "./provider.ts";

// Registro de proveedores. Para integrar Mercado Pago: implementar `PaymentProvider` en
// `mercadopago.ts` (ver Lotus Obsidian/Capa de pagos.md), importarlo aquí y fijar
// PAYMENT_PROVIDER=mercadopago en el entorno. El resto de la app no cambia.
const REGISTRY: Partial<Record<ProviderId, PaymentProvider>> = {
  mock: mockProvider,
};

/** Proveedor activo según PAYMENT_PROVIDER (por defecto el mock). Falla si el id no está registrado. */
export function getPaymentProvider(id: string | undefined = process.env.PAYMENT_PROVIDER): PaymentProvider {
  const key = (id?.trim() || "mock") as ProviderId;
  const provider = REGISTRY[key];
  if (!provider) throw new Error(`Proveedor de pagos «${key}» no disponible. Registrados: ${Object.keys(REGISTRY).join(", ")}.`);
  return provider;
}

export type { PaymentProvider, ProviderId } from "./provider.ts";
