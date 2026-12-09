// Comisión estimada de Mercado Pago por cobro. Los cobros entran a la cuenta de Mercado Pago de Lotus,
// que la traslada al comercio sin margen. La tarifa depende del plazo de liberación del dinero (T+X):
// cuanto más largo el plazo, menor el porcentaje. A todos se suma $800 COP fijos y IVA 19 % sobre la comisión.
// Aritmética entera y un único redondeo al peso (mitad hacia arriba) para que base de datos, pantalla
// y pruebas coincidan al peso. La cifra real llega con cada cobro.

export type ReleaseTerm = "t0" | "t7" | "t14";

export interface ReleaseTermInfo {
  id: ReleaseTerm;
  label: string;
  /** Días hasta que el dinero queda disponible para retirar. */
  days: number;
  /** Porcentaje de la comisión en puntos básicos (329 = 3,29 %). */
  percentBps: number;
}

export const RELEASE_TERMS: readonly ReleaseTermInfo[] = [
  { id: "t0", label: "El mismo día", days: 0, percentBps: 329 },
  { id: "t7", label: "A 7 días", days: 7, percentBps: 299 },
  { id: "t14", label: "A 14 días", days: 14, percentBps: 279 },
];

export const MP_FIXED_FEE_COP = 800;
export const MP_IVA_PCT = 19;

/** Comisión estimada de Mercado Pago (con IVA) sobre un cobro, en pesos enteros. */
export function mpFeeEstimate(amountCop: number, term: ReleaseTerm = "t0"): number {
  if (!Number.isSafeInteger(amountCop) || amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  const info = RELEASE_TERMS.find((t) => t.id === term);
  if (!info) throw new RangeError("plazo de liberación desconocido");
  // base = amount*bps/10_000 + 800  (escalada ×1e4 → amount*bps + 8_000_000); IVA ×119/100 → divisor 1e6.
  return Math.floor(((amountCop * info.percentBps + MP_FIXED_FEE_COP * 10_000) * (100 + MP_IVA_PCT) + 500_000) / 1_000_000);
}
