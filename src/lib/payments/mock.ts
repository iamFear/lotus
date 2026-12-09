import type {
  ChargeInput, ChargeResult, PaymentProvider, StartSubscriptionInput, StartSubscriptionResult,
} from "./provider.ts";

// Proveedor de prueba: no mueve dinero, no pide ni guarda tarjetas y no llama a ninguna red.
// Aprueba todo salvo que el pagador pida simular un rechazo. Sirve para recorrer el producto de
// punta a punta mientras no exista la pasarela real.

const rejected = { status: "rejected", reason: "La tarjeta de prueba fue rechazada por el banco simulado." } as const;
const ref = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

export const mockProvider: PaymentProvider = {
  id: "mock",
  label: "Pagos de prueba",
  sandbox: true,
  supportsSimulation: true,
  managesSchedule: false,

  async startSubscription(input: StartSubscriptionInput): Promise<StartSubscriptionResult> {
    if (input.simulate === "rechazado") return rejected;
    return { status: "approved", providerRef: ref("mock_sub"), chargeRef: ref("mock_ch") };
  },

  async chargeInstallment(input: ChargeInput): Promise<ChargeResult> {
    if (input.simulate === "rechazado") return rejected;
    return { status: "approved", chargeRef: ref("mock_ch") };
  },

  async cancelSubscription(): Promise<void> {
    // Nada que cancelar: el mock no guarda estado.
  },
};
