import { parseCspReports } from "@/lib/security/csp";
import { guardRate } from "@/lib/security/guard";
import { safeLog } from "@/lib/security/log";
import { clientIpFrom } from "@/lib/security/rateLimit";

// Reportes de violaciones de CSP que manda el navegador (B-27 a). Sin autenticación: tamaño y tasa limitados, y solo se
// registra la directiva y el host bloqueado. El resto del reporte (que trae la URL de la página, incluido el token de
// /s/<token>) se descarta sin guardarse.
const TYPES = ["application/csp-report", "application/reports+json"];
const MAX_BYTES = 16 * 1024;

/** Lee hasta MAX_BYTES; null si se pasa, sin cargar en memoria el resto. */
async function readCapped(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!TYPES.includes(type)) return new Response(null, { status: 415 });

  const rate = await guardRate("cspReport", {}, { ip: clientIpFrom((n) => request.headers.get(n)) });
  if (!rate.allowed) return new Response(null, { status: 429, headers: { "Retry-After": String(rate.retryAfter) } });

  const text = await readCapped(request);
  if (text === null) return new Response(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  for (const v of parseCspReports(json)) safeLog("csp", "violacion", { directiva: v.directive, origen: v.origin });
  return new Response(null, { status: 204 });
}
