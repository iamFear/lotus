// Comisión de Lotus por cuota aprobada. Tarifa propuesta «recaudo en la cuenta de Lotus»: 4,49 % +
// $1.200 COP, con la comisión de la pasarela incluida (Lotus Obsidian/Comisión por transacción.md).
// Es una propuesta pendiente de aprobación: por eso vive en un solo lugar y la UI la llama «estimada».
// Aritmética entera y un único redondeo (mitad hacia arriba) para que base de datos, pantalla y
// pruebas coincidan al peso.

export const LOTUS_FEE = { percentBps: 449, fixedCop: 1_200 } as const;

/** Comisión de Lotus sobre una cuota, en pesos enteros. */
export function lotusFee(amountCop: number): number {
  if (!Number.isSafeInteger(amountCop) || amountCop <= 0) throw new RangeError("amountCop debe ser un entero positivo");
  const variable = Math.floor((amountCop * LOTUS_FEE.percentBps + 5_000) / 10_000);
  return variable + LOTUS_FEE.fixedCop;
}

/** Lo que recibe el comercio por cuota tras la comisión. */
export function netAfterFee(amountCop: number): number {
  return amountCop - lotusFee(amountCop);
}
