// Neto explicado de un cobro y de un periodo (docs/SPEC.md B-25). Funciones puras, en pesos enteros:
// sin red ni fechas implícitas, para probarlas igual con datos de Postgres que con datos simulados.
//
//   neto = monto bruto − comisión de Mercado Pago (con IVA) − comisión de Lotus (plan Gratis) − retenciones
//
// Mercado Pago informa la comisión con el IVA incluido y sin desglose (el reporte de liberaciones la
// define como «Incluye IVA»), así que el IVA se DERIVA: base = comisión / 1,19 redondeada al peso
// (mitades hacia arriba) y IVA = comisión − base. Así base + IVA suman la comisión al peso, siempre.
import type { Transaction, TxKind } from "./demo.ts";

const IVA_PCT = 19;

export interface ChargeNet {
  /** Monto cobrado al cliente. */
  gross: number;
  /** Comisión de Mercado Pago sin IVA (derivada). */
  feeBase: number;
  /** IVA de la comisión (derivado). */
  feeVat: number;
  /** Comisión de Lotus del plan (Gratis: 1 % del cobro; sin IVA derivado). 0 = no aplica. */
  lotusFee: number;
  /** Retenciones (en la fuente, ICA…) que reportó la pasarela. */
  withholding: number;
  /** gross − feeBase − feeVat − lotusFee − withholding. */
  net: number;
}

/** Separa una comisión con IVA incluido en base e IVA. La suma devuelve siempre la comisión. */
export function splitFeeVat(feeWithVatCop: number): { base: number; vat: number } {
  if (!Number.isSafeInteger(feeWithVatCop) || feeWithVatCop < 0) throw new RangeError("La comisión debe ser un entero ≥ 0");
  // round(fee × 100 / 119) con mitades hacia arriba, en enteros: floor((fee × 200 + 119) / 238).
  const base = Math.floor((feeWithVatCop * 200 + (100 + IVA_PCT)) / (2 * (100 + IVA_PCT)));
  return { base, vat: feeWithVatCop - base };
}

export function isReversal(t: Pick<Transaction, "kind">): boolean {
  return t.kind === "reembolso" || t.kind === "contracargo";
}

/** Cobro recibido y aprobado con su comisión real registrada (las cuentas demo no la tienen). */
export function hasBreakdown(t: Transaction): boolean {
  return !isReversal(t) && t.type === "recibida" && t.status === "aprobada" && t.fee !== undefined;
}

/** Desglose de un cobro; null si el movimiento no tiene comisión registrada. */
export function chargeNet(t: Transaction): ChargeNet | null {
  if (!hasBreakdown(t)) return null;
  const fee = t.fee ?? 0;
  const withholding = t.withholding ?? 0;
  // `fee` es la comisión total guardada; la de Lotus va aparte y el IVA solo se deriva de la de Mercado Pago.
  const lotusFee = Math.min(Math.max(t.lotusFee ?? 0, 0), fee);
  const { base, vat } = splitFeeVat(fee - lotusFee);
  return { gross: t.amount, feeBase: base, feeVat: vat, lotusFee, withholding, net: t.amount - fee - withholding };
}

/**
 * Lo que este movimiento aporta al neto del periodo: un cobro aprobado suma monto − comisión −
 * retenciones; una enviada aprobada, un reembolso o un contracargo restan su monto; lo demás
 * (pendientes, fallidas, filas de la demo con estado «reembolso» sin `kind`) no aporta.
 */
export function netContribution(t: Transaction): number {
  if (isReversal(t)) return -t.amount;
  if (t.status !== "aprobada") return 0;
  if (t.type === "enviada") return -t.amount;
  return t.amount - (t.fee ?? 0) - (t.withholding ?? 0);
}

export interface Reversal {
  kind: Exclude<TxKind, "cobro">;
  /** Valor devuelto al pagador (siempre positivo). */
  amount: number;
}

/**
 * Valida un reembolso o contracargo contra su cobro original y lo que ya se revirtió. Misma regla que
 * `lotus_record_reversal` en la base: el cobro debe estar aprobado, el valor es un entero positivo y la
 * suma de lo revertido no supera el monto del cobro. No toca la comisión: Lotus no asume que Mercado
 * Pago la devuelva (el cobro conserva su comisión y el reverso solo resta lo devuelto).
 */
export function checkReversal(original: Transaction, previous: Reversal[], next: Reversal): void {
  if (isReversal(original) || original.type !== "recibida" || original.status !== "aprobada") {
    throw new RangeError("Solo se puede revertir un cobro recibido y aprobado");
  }
  if (next.kind !== "reembolso" && next.kind !== "contracargo") throw new RangeError("Tipo de reverso no válido");
  if (!Number.isSafeInteger(next.amount) || next.amount <= 0) throw new RangeError("El valor revertido debe ser un entero positivo");
  const done = previous.reduce((a, r) => a + r.amount, 0);
  if (done + next.amount > original.amount) throw new RangeError("Lo revertido no puede superar el monto del cobro");
}

/** Arma el movimiento de reverso (negativo en el neto) ligado al cobro original. */
export function buildReversal(original: Transaction, previous: Reversal[], next: Reversal, id: string, at: Date): Transaction {
  checkReversal(original, previous, next);
  return {
    id,
    date: at.toISOString(),
    amount: next.amount,
    method: original.method,
    status: "reembolso",
    type: "enviada",
    customer: original.customer,
    description: `${next.kind === "reembolso" ? "Reembolso" : "Contracargo"}${original.description ? ` · ${original.description}` : ""}`,
    source: original.source,
    kind: next.kind,
    parentId: original.id,
    sandbox: original.sandbox,
  };
}

/** Texto de un reverso para la tabla: «Reembolso parcial», «Reembolso total», «Contracargo». */
export function reversalLabel(t: Transaction, parent?: Transaction): string {
  if (t.kind === "contracargo") return "Contracargo";
  return parent && t.amount < parent.amount ? "Reembolso parcial" : "Reembolso";
}
