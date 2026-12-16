// Política de seguridad de contenido (MP-07, B-27 a). Puro: la usa src/proxy.ts y se prueba sin Next.

export type CspMode = "report-only" | "enforce" | "off";

export const CSP_REPORT_PATH = "/api/csp-report";
export const CSP_REPORT_GROUP = "csp";

/** LOTUS_CSP: «enforce» bloquea, «off» no manda nada; vacío o cualquier otro valor solo reporta (no rompe pagos). */
export function cspMode(raw: string | undefined): CspMode {
  const v = raw?.trim().toLowerCase();
  return v === "enforce" || v === "off" ? v : "report-only";
}

export function cspHeaderName(mode: Exclude<CspMode, "off">): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

// Mercado Pago (Card Payment Brick). Orígenes tomados del SDK v2 y del bundle del Brick: el SDK carga sus componentes
// desde http2.mlstatic.com, la tarjeta se escribe en iframes de secure-fields / api-static y la métrica va a
// api.mercadolibre.com. Los comodines cubren la huella antifraude, que elige subdominios en tiempo de ejecución.
const MP_SCRIPT = ["https://sdk.mercadopago.com", "https://http2.mlstatic.com"];
const MP_CONNECT = ["https://api.mercadopago.com", "https://*.mercadopago.com", "https://api.mercadolibre.com", "https://http2.mlstatic.com"];
const MP_FRAME = ["https://*.mercadopago.com", "https://*.mercadolibre.com", "https://*.mercadolivre.com"];
// La huella antifraude pide imágenes a mercadolibre.com y mercadolivre.com (visto en el navegador, también en Colombia).
const MP_IMG = ["https://*.mercadopago.com", "https://*.mercadolibre.com", "https://*.mercadolivre.com", "https://http2.mlstatic.com"];
const MP_ASSETS = ["https://http2.mlstatic.com"]; // estilos y fuentes del Brick
// hCaptcha pide estos dos (sin fijar subdominios) en script, frame, style y connect.
const HCAPTCHA = ["https://hcaptcha.com", "https://*.hcaptcha.com"];

/** Origen http(s) de una URL, o null. Sirve para no fijar el ID del proyecto de Supabase en el código. */
export function originOf(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

export interface CspOptions {
  nonce: string;
  mode: Exclude<CspMode, "off">;
  /** `next dev`: React necesita eval y la recarga en caliente usa WebSocket. */
  dev?: boolean;
  supabaseUrl?: string;
  /** La petición llegó por https: se puede pedir `upgrade-insecure-requests` (en http local rompería la carga). */
  https?: boolean;
}

export function buildCsp({ nonce, mode, dev = false, supabaseUrl, https = false }: CspOptions): string {
  const supabase = originOf(supabaseUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // Con 'strict-dynamic' los navegadores modernos ignoran 'self' y los dominios: solo corre lo que lleva el nonce y
    // lo que esos scripts carguen. Los dominios quedan como respaldo para navegadores sin CSP nivel 3.
    ["script-src", ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...MP_SCRIPT, ...HCAPTCHA, ...(dev ? ["'unsafe-eval'"] : [])]],
    // 'unsafe-inline' SOLO en estilos: el Brick, hCaptcha y Recharts escriben atributos `style` y etiquetas <style> en
    // tiempo de ejecución, sin forma de darles nonce (y un nonce aquí anularía 'unsafe-inline'). No ejecuta código.
    ["style-src", ["'self'", "'unsafe-inline'", ...MP_ASSETS, ...HCAPTCHA]],
    ["img-src", ["'self'", "data:", "blob:", ...MP_IMG]],
    ["font-src", ["'self'", "data:", ...MP_ASSETS]], // Inter la sirve Lotus (next/font)
    ["connect-src", ["'self'", ...(supabase ? [supabase] : []), ...MP_CONNECT, ...HCAPTCHA, ...(dev ? ["ws:"] : [])]],
    ["frame-src", ["'self'", ...MP_FRAME, ...HCAPTCHA]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["report-uri", [CSP_REPORT_PATH]],
    ["report-to", [CSP_REPORT_GROUP]],
  ];
  // Los navegadores ignoran esta directiva en modo solo reporte.
  if (mode === "enforce" && https && !dev) directives.push(["upgrade-insecure-requests", []]);
  return directives.map(([name, values]) => [name, ...values].join(" ")).join("; ");
}

// --- Reportes de violaciones ---

export interface CspViolation { directive: string; origin: string }

const KEYWORDS = new Set(["inline", "eval", "wasm-eval", "self", "data", "blob"]);

/** Reduce lo bloqueado a su host (o palabra clave). Nunca conserva ruta, query ni fragmento. */
function blockedOrigin(value: unknown): string {
  if (typeof value !== "string") return "desconocido";
  const v = value.trim();
  const word = v.replace(/:$/, "").toLowerCase();
  if (KEYWORDS.has(word)) return word;
  try {
    const u = new URL(v);
    return ["http:", "https:", "ws:", "wss:"].includes(u.protocol) ? u.host : "otro";
  } catch {
    return "desconocido";
  }
}

function violation(body: unknown): CspViolation | null {
  if (!body || typeof body !== "object") return null;
  const r = body as Record<string, unknown>;
  const raw = r["effective-directive"] ?? r.effectiveDirective ?? r["violated-directive"] ?? r.violatedDirective;
  if (typeof raw !== "string") return null;
  const directive = raw.trim().split(/\s+/)[0];
  if (!/^[a-z-]{1,40}$/.test(directive)) return null;
  return { directive, origin: blockedOrigin(r["blocked-uri"] ?? r.blockedURL) };
}

/** Entiende `application/csp-report` (un objeto) y `application/reports+json` (lista). */
export function parseCspReports(json: unknown, max = 5): CspViolation[] {
  const bodies = Array.isArray(json)
    ? json.filter((e) => e?.type === "csp-violation").map((e) => e.body)
    : [(json as Record<string, unknown> | null)?.["csp-report"]];
  return bodies.map(violation).filter((v): v is CspViolation => v !== null).slice(0, max);
}
