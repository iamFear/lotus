import { mercadoPagoProvider } from "./mercadopago.ts";
import { mockProvider } from "./mock.ts";
import type { PaymentProvider, ProviderId } from "./provider.ts";

// Registro de proveedores. Se activa uno con PAYMENT_PROVIDER (mock por defecto; mercadopago en la
// beta con sandbox). El resto de la app solo habla con la interfaz `PaymentProvider`.
const REGISTRY: Partial<Record<ProviderId, PaymentProvider>> = {
  mock: mockProvider,
  mercadopago: mercadoPagoProvider,
};

/** Proveedor activo según PAYMENT_PROVIDER (por defecto el mock). Falla si el id no está registrado. */
export function getPaymentProvider(id: string | undefined = process.env.PAYMENT_PROVIDER): PaymentProvider {
  const key = (id?.trim() || "mock") as ProviderId;
  const provider = REGISTRY[key];
  if (!provider) throw new Error(`Proveedor de pagos «${key}» no disponible. Registrados: ${Object.keys(REGISTRY).join(", ")}.`);
  return provider;
}

export type { PaymentProvider, ProviderId } from "./provider.ts";

/** ¿El proveedor (por id guardado en una suscripción) lleva él mismo el calendario de cuotas? Desconocido = true (no se cobra a ciegas). */
export function providerManagesSchedule(id: string): boolean {
  return REGISTRY[id as ProviderId]?.managesSchedule ?? true;
}
