// Datos de liquidación del comercio (B-16): validación y enmascarado. Funciones puras, sin dependencias
// de Next, para probarlas con node --experimental-strip-types. Los formatos replican los checks de
// public.merchant_payout_accounts: la base es la última barrera.

export const DOCUMENT_TYPES = [
  { id: "CC", label: "Cédula de ciudadanía" },
  { id: "CE", label: "Cédula de extranjería" },
  { id: "NIT", label: "NIT" },
  { id: "PP", label: "Pasaporte" },
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number]["id"];

export const ACCOUNT_TYPES = [
  { id: "ahorros", label: "Ahorros" },
  { id: "corriente", label: "Corriente" },
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number]["id"];

/** Sugerencias para el campo de banco (texto libre: hay más entidades que las de la lista). */
export const BANK_SUGGESTIONS = [
  "Bancolombia", "Banco de Bogotá", "Davivienda", "BBVA Colombia", "Banco de Occidente", "Banco Popular",
  "Banco AV Villas", "Scotiabank Colpatria", "Banco Caja Social", "Itaú", "Nequi", "Daviplata", "Lulo Bank", "Nu Colombia",
] as const;

export interface PayoutAccountInput {
  holderName: string;
  documentType: DocumentType;
  documentNumber: string;
  bankName: string;
  accountType: AccountType;
  accountNumber: string;
}

export type PayoutAccountField = keyof PayoutAccountInput;
export type PayoutAccountErrors = Partial<Record<PayoutAccountField, string>>;

const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const text = (v: unknown) => (typeof v === "string" ? v : "").normalize("NFC").replace(/\s+/g, " ").trim();

/** Valida y normaliza los datos del formulario. Documento y cuenta: se quitan espacios, puntos y guiones. */
export function parsePayoutAccount(
  raw: Record<string, unknown>,
): { ok: true; value: PayoutAccountInput } | { ok: false; errors: PayoutAccountErrors } {
  const errors: PayoutAccountErrors = {};

  const holderName = text(raw.holderName);
  if (holderName.length < 3 || holderName.length > 120 || CONTROL_RE.test(holderName)) {
    errors.holderName = "Escribe el nombre completo del titular (3 a 120 caracteres).";
  }

  const documentType = text(raw.documentType);
  if (!DOCUMENT_TYPES.some((d) => d.id === documentType)) errors.documentType = "Elige el tipo de documento.";

  const documentNumber = text(raw.documentNumber).replace(/[\s.\-]/g, "");
  if (!/^[A-Za-z0-9]{5,15}$/.test(documentNumber)) {
    errors.documentNumber = "Entre 5 y 15 caracteres, solo letras y números.";
  }

  const bankName = text(raw.bankName);
  if (bankName.length < 2 || bankName.length > 60 || CONTROL_RE.test(bankName)) {
    errors.bankName = "Escribe el nombre del banco o entidad.";
  }

  const accountType = text(raw.accountType);
  if (!ACCOUNT_TYPES.some((a) => a.id === accountType)) errors.accountType = "Elige el tipo de cuenta.";

  const accountNumber = text(raw.accountNumber).replace(/[\s.\-]/g, "");
  if (!/^[0-9]{6,20}$/.test(accountNumber)) errors.accountNumber = "Entre 6 y 20 dígitos, sin letras.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      holderName, documentType: documentType as DocumentType, documentNumber: documentNumber.toUpperCase(),
      bankName, accountType: accountType as AccountType, accountNumber,
    },
  };
}

/** Últimos 4 dígitos de un número de cuenta (la base los deriva igual: right(account_number, 4)). */
export function accountLast4(accountNumber: string): string {
  return accountNumber.slice(-4);
}

/** «•••• 1234». Solo recibe los últimos 4: nunca el número completo. */
export function maskedAccount(last4: string | null | undefined): string {
  const digits = (last4 ?? "").replace(/\D/g, "").slice(-4);
  return digits ? `•••• ${digits}` : "••••";
}

export function accountTypeLabel(id: string): string {
  return ACCOUNT_TYPES.find((a) => a.id === id)?.label ?? id;
}
