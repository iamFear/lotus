export type TxMethod = "Tarjeta" | "PSE" | "Nequi" | "Bre-B" | "Link";
export type TxStatus = "aprobada" | "pendiente" | "fallida" | "reembolso";
export type TxType = "recibida" | "enviada";
export type TxKind = "cobro" | "reembolso" | "contracargo";

export interface DemoUser {
  id: string;
  email: string;
  name: string;
  business: string;
  passHash: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  date: string; // ISO
  amount: number; // COP
  method: TxMethod;
  status: TxStatus;
  type: TxType;
  customer: string;
  description: string;
  /** Origen del movimiento (solo cuentas reales): 'mock' = cobro del proveedor de prueba. */
  source?: "demo" | "mock" | "provider";
  /** 'cobro' (o ausente) | 'reembolso' | 'contracargo': estos dos restan y se ligan al cobro por `parentId` (B-25). */
  kind?: TxKind;
  parentId?: string;
  /** Solo cobros de cuentas reales (B-25): comisión de la pasarela con IVA incluido y retenciones, en COP. */
  fee?: number;
  /** Parte de `fee` que es comisión de Lotus (plan Gratis, 1 %); el resto es de la pasarela. 0 o ausente = ninguna. */
  lotusFee?: number;
  withholding?: number;
  /** Neto que informa la pasarela (solo para conciliar). null = no lo informó. */
  mpNet?: number | null;
  /** Fecha en que el dinero queda disponible (ISO). null = la pasarela aún no la informó. */
  releaseAt?: string | null;
  /** true = cobro de prueba (sandbox de Mercado Pago o proveedor de simulación). */
  sandbox?: boolean;
}

export type RangeKey = "dia" | "semana" | "mes" | "anio";

// ---------- utils hash / random determinista (grado demo) ----------
export function hashEmail(email: string): number {
  let h = 2166136261;
  for (let i = 0; i < email.length; i++) {
    h ^= email.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shaDemo(s: string): string {
  // Hash demo no criptográfico fuerte. En producción se usa Supabase Auth (bcrypt).
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}

// ---------- storage local ----------
const USERS_KEY = "lotus_users_v1";
const SESSION_KEY = "lotus_session_v1";
const txKey = (userId: string) => `lotus_tx_${userId}_v1`;

function readUsers(): DemoUser[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
  } catch {
    return [];
  }
}
function writeUsers(u: DemoUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(u));
}

export function getSessionUser(): DemoUser | null {
  if (typeof window === "undefined") return null;
  const id = localStorage.getItem(SESSION_KEY);
  if (!id) return null;
  return readUsers().find((u) => u.id === id) || null;
}

export function registerLocal(
  email: string,
  password: string,
  name: string,
  business: string
): { user?: DemoUser; error?: string } {
  email = email.trim().toLowerCase();
  if (!email.includes("@")) return { error: "Ingresa un correo válido." };
  if (password.length < 6) return { error: "La contraseña debe tener al menos 6 caracteres." };
  const users = readUsers();
  if (users.some((u) => u.email === email))
    return { error: "Esta cuenta ya existe. Inicia sesión." };
  const user: DemoUser = {
    id: "u_" + Math.random().toString(36).slice(2, 10),
    email,
    name: name.trim() || email.split("@")[0],
    business: business.trim() || "Mi negocio",
    passHash: shaDemo("lotus$" + email + "$" + password),
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeUsers(users);
  localStorage.setItem(SESSION_KEY, user.id);
  seedTransactionsFor(user);
  return { user };
}

export function loginLocal(
  email: string,
  password: string
): { user?: DemoUser; error?: string; notFound?: boolean } {
  email = email.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.email === email);
  if (!found) return { error: "No encontramos una cuenta con ese correo.", notFound: true };
  if (found.passHash !== shaDemo("lotus$" + email + "$" + password))
    return { error: "Contraseña incorrecta. Inténtalo de nuevo." };
  localStorage.setItem(SESSION_KEY, found.id);
  // si no tiene tx (usuario viejo), generar
  if (!localStorage.getItem(txKey(found.id))) seedTransactionsFor(found);
  return { user: found };
}

export function logoutLocal() {
  localStorage.removeItem(SESSION_KEY);
}

// ---------- seed 12 meses ----------
const CUSTOMERS = [
  "Café Cultor", "Hotel Casa Palma", "Agencia Andina", "Tienda Nómada",
  "Freelance — S. Vargas", "Clínica Dental Sonría", "Librería Central",
  "Restaurante Brasa", "Cowork La Casa", "Boutique Floresta",
  "Turismo Guatapé Go", "SaaS Andino", "Mercado Orgánico", "Taller Moto Sur",
];
const CONCEPTS = [
  "Pago de reserva", "Compra online", "Mensualidad", "Link de pago WhatsApp",
  "Checkout web", "QR en punto de venta", "Suscripción", "Anticipo 50%",
];

// Colombia es UTC−5 todo el año. El seed usa el calendario de Bogotá, no la zona del navegador.
const BOGOTA_OFFSET_MS = 5 * 3_600_000;
// Si el movimiento más reciente guardado es más viejo que esto, el dataset demo se regenera.
const DEMO_MAX_AGE_MS = 36 * 3_600_000;

export function seedTransactionsFor(user: DemoUser, now: Date = new Date()): Transaction[] {
  const rand = mulberry32(hashEmail(user.email));
  const txs: Transaction[] = [];
  // `today` lleva en sus campos UTC la fecha de pared de Bogotá (se lee con getUTC*).
  const today = new Date(now.getTime() - BOGOTA_OFFSET_MS);
  today.setUTCHours(12, 0, 0, 0);
  let n = 0;
  for (let d = 364; d >= 0; d--) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - d);
    const month = date.getUTCMonth(); // 0-11
    const dow = date.getUTCDay();
    // estacionalidad: dic + nov alto, ene bajo, finde hotelero alto
    let base = 3 + Math.floor(rand() * 4);
    if (month === 11) base += 3;
    if (month === 10) base += 2;
    if (month === 0) base -= 1;
    if (dow === 5 || dow === 6) base += 1;
    // crecimiento del negocio en el año
    const growth = 1 + ((364 - d) / 364) * 0.9;
    const count = Math.max(0, Math.round(base * growth + (rand() * 2 - 1)));
    for (let i = 0; i < count; i++) {
      const r = rand();
      const method: TxMethod =
        r < 0.34 ? "Tarjeta" : r < 0.58 ? "PSE" : r < 0.74 ? "Nequi" : r < 0.86 ? "Bre-B" : "Link";
      const s = rand();
      const status: TxStatus =
        s < 0.87 ? "aprobada" : s < 0.92 ? "pendiente" : s < 0.97 ? "fallida" : "reembolso";
      const type: TxType = rand() < 0.78 ? "recibida" : "enviada";
      // log-normal aprox ticket 45k - 650k
      const amount =
        Math.round((45000 + Math.pow(rand(), 1.6) * 600000 + (method === "Tarjeta" ? 40000 : 0)) / 100) * 100;
      const hh = 8 + Math.floor(rand() * 13);
      const mm = Math.floor(rand() * 60);
      const dt = new Date(date);
      dt.setUTCHours(hh + 5, mm, 0, 0); // hh:mm en Bogotá = hh+5 en UTC (instante real)
      txs.push({
        id: `tx_${user.id.slice(2, 6)}_${n++}`,
        date: dt.toISOString(),
        amount,
        method,
        status,
        type,
        customer: CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)],
        description: CONCEPTS[Math.floor(rand() * CONCEPTS.length)],
      });
    }
  }
  txs.sort((a, b) => +new Date(b.date) - +new Date(a.date));
  try {
    localStorage.setItem(txKey(user.id), JSON.stringify(txs));
  } catch {}
  return txs;
}

export function loadTransactions(userId: string): Transaction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(txKey(userId));
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

/** true si el dataset no llega hasta (casi) hoy: sin regenerarlo, Día y Semana quedarían vacíos. */
export function isStale(txs: Transaction[], now: Date = new Date()): boolean {
  if (txs.length === 0) return true;
  const newest = txs.reduce((max, t) => Math.max(max, Date.parse(t.date) || 0), 0);
  return newest < now.getTime() - DEMO_MAX_AGE_MS;
}

/** Movimientos de la cuenta demo, regenerados (deterministas por correo) si quedaron viejos. */
export function loadDemoTransactions(user: DemoUser, now: Date = new Date()): Transaction[] {
  const txs = loadTransactions(user.id);
  return isStale(txs, now) ? seedTransactionsFor(user, now) : txs;
}
