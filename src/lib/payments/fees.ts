// Comisión estimada de Mercado Pago por cobro. Los cobros entran a la cuenta de Mercado Pago de Lotus,
// que recibe el dinero el mismo día y traslada la comisión al comercio sin margen. Por eso TODOS los cobros
// pagan la tarifa del mismo día: 3,294 % + $800 COP fijos + IVA 19 % sobre la comisión, en todos los planes.
// El plazo de retiro (T+X) ya no cambia la comisión: solo dice cuándo puede retirar el comercio.
// Aritmética entera y un único redondeo al peso (mitad hacia arriba) para que base de datos, pantalla
// y pruebas coincidan al peso. La cifra real llega con cada cobro.

export type ReleaseTerm = "t0" | "t14";

export interface ReleaseTermInfo {
  id: ReleaseTerm;
  label: string;
  /** Días hasta que el comercio puede retirar el dinero. */
  days: number;
}

export const RELEASE_TERMS: readonly ReleaseTermInfo[] = [
  { id: "t0", label: "El mismo día", days: 0 },
  { id: "t14", label: "A 14 días", days: 14 },
];

/** Porcentaje de la comisión en décimas de punto básico, es decir, sobre 100.000 (3294 = 3,294 %). Calibrado con los cobros del sandbox: $30.000 → $2.128, $50.000 → $2.912, $100.000 → $4.872. */
export const MP_PERCENT_SCALE = 100_000;
export const MP_PERCENT_RATE = 3294;
export const MP_FIXED_FEE_COP = 800;
export const MP_IVA_PCT = 19;

/** Comisión estimada de Mercado Pago (con IVA) sobre un cobro, en pesos enteros. */
export function mpFeeEstimate(amountCop: number): number {
  if (!Number.isSafeInteger(amountCop) || amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  // base = amount*rate/100_000 + 800  (escalada ×1e5 → amount*rate + 80_000_000); IVA ×119/100 → divisor 1e7.
  return Math.floor(((amountCop * MP_PERCENT_RATE + MP_FIXED_FEE_COP * MP_PERCENT_SCALE) * (100 + MP_IVA_PCT) + 5_000_000) / 10_000_000);
}
