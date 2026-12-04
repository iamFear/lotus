export type TxMethod = "Tarjeta" | "PSE" | "Nequi" | "Bre-B" | "Link";
export type TxStatus = "aprobada" | "pendiente" | "fallida" | "reembolso";
export type TxType = "recibida" | "enviada";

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

export function seedTransactionsFor(user: DemoUser): Transaction[] {
  const rand = mulberry32(hashEmail(user.email));
  const txs: Transaction[] = [];
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  let n = 0;
  for (let d = 364; d >= 0; d--) {
    const date = new Date(today);
    date.setDate(date.getDate() - d);
    const month = date.getMonth(); // 0-11
    const dow = date.getDay();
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
      dt.setHours(hh, mm, 0, 0);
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

// ---------- agregaciones ----------
export function filterByRange(txs: Transaction[], range: RangeKey, onlyApproved = false): Transaction[] {
  const now = new Date();
  const start = new Date(now);
  if (range === "dia") start.setDate(start.getDate() - 1);
  if (range === "semana") start.setDate(start.getDate() - 7);
  if (range === "mes") start.setDate(start.getDate() - 30);
  if (range === "anio") start.setDate(start.getDate() - 365);
  return txs.filter((t) => {
    if (onlyApproved && t.status !== "aprobada") return false;
    return new Date(t.date) >= start;
  });
}

export function summarize(txs: Transaction[]) {
  const ok = txs.filter((t) => t.status === "aprobada");
  const inflow = ok.filter((t) => t.type === "recibida").reduce((a, t) => a + t.amount, 0);
  const outflow = ok.filter((t) => t.type === "enviada").reduce((a, t) => a + t.amount, 0);
  const count = txs.length;
  const approval = txs.length ? (ok.length / txs.length) * 100 : 0;
  const ticket = ok.length ? inflow / Math.max(1, ok.filter((t) => t.type === "recibida").length) : 0;
  return { inflow, outflow, net: inflow - outflow, count, approval, ticket };
}

export function groupForChart(txs: Transaction[], range: RangeKey) {
  const ok = txs.filter((t) => t.status === "aprobada" && t.type === "recibida");
  const map = new Map<string, number>();
  const fmt = (d: Date) => {
    if (range === "dia")
      return d.toLocaleTimeString("es-CO", { hour: "2-digit", hour12: false }) + ":00";
    if (range === "anio")
      return d.toLocaleDateString("es-CO", { month: "short" });
    return d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
  };
  // buckets base para que el gráfico no quede vacío
  const now = new Date();
  const buckets: string[] = [];
  if (range === "dia") {
    for (let h = 0; h < 24; h += 2) buckets.push(String(h).padStart(2, "0") + ":00");
  } else if (range === "semana") {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now); d.setDate(d.getDate() - i);
      buckets.push(fmt(d));
    }
  } else if (range === "mes") {
    for (let i = 29; i >= 0; i -= 2) {
      const d = new Date(now); d.setDate(d.getDate() - i);
      buckets.push(fmt(d));
    }
  } else {
    const labels = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now); d.setMonth(d.getMonth() - i);
      buckets.push(labels[d.getMonth()]);
    }
  }
  buckets.forEach((b) => map.set(b, 0));
  ok.forEach((t) => {
    const k = fmt(new Date(t.date));
    // mapea hora exacta al bucket de 2h en vista día
    let key = k;
    if (range === "dia") {
      const h = new Date(t.date).getHours();
      key = String(Math.floor(h / 2) * 2).padStart(2, "0") + ":00";
    }
    if (range === "anio") {
      const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
      key = months[new Date(t.date).getMonth()];
    }
    map.set(key, (map.get(key) || 0) + t.amount);
  });
  // En semana/mes la etiqueta puede repetirse por año; consolidamos en orden de buckets
  if (range === "semana" || range === "mes") {
    return buckets.map((b) => ({ label: b, total: map.get(b) || 0 }));
  }
  return [...map.entries()].map(([label, total]) => ({ label, total }));
}

export function byMethod(txs: Transaction[]) {
  const ok = txs.filter((t) => t.status === "aprobada");
  const methods: TxMethod[] = ["Tarjeta", "PSE", "Nequi", "Bre-B", "Link"];
  return methods.map((m) => ({
    name: m,
    value: ok.filter((t) => t.method === m).reduce((a, t) => a + t.amount, 0),
    count: ok.filter((t) => t.method === m).length,
  }));
}
