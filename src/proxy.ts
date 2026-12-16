import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CSP_REPORT_GROUP, CSP_REPORT_PATH, buildCsp, cspHeaderName, cspMode } from "@/lib/security/csp";
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";

// Refresca la sesión de Supabase en cada navegación y reescribe las cookies renovadas.
// También saca de /login y /register a quien ya tiene sesión. El acceso a datos privados
// lo decide RLS en la base, no este archivo.
//
// Además pone la CSP con un nonce por petición (B-27 a): Next lee la cabecera CSP de la PETICIÓN para firmar sus
// scripts, y el navegador recibe la misma en la respuesta. LOTUS_CSP: report-only (por defecto) | enforce | off.
function contentSecurityPolicy(request: NextRequest): { name: string; value: string } | null {
  const mode = cspMode(process.env.LOTUS_CSP);
  if (mode === "off") return null;
  const value = buildCsp({
    nonce: Buffer.from(crypto.randomUUID()).toString("base64"),
    mode,
    dev: process.env.NODE_ENV === "development",
    supabaseUrl: SUPABASE_URL,
    https: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
  });
  return { name: cspHeaderName(mode), value };
}

export async function proxy(request: NextRequest) {
  const csp = contentSecurityPolicy(request);
  // Se copian las cabeceras en cada llamada porque Supabase puede reescribir las cookies de la petición.
  const next = () => {
    const headers = new Headers(request.headers);
    // Nada que mande el cliente puede decidir el nonce.
    headers.delete("content-security-policy");
    headers.delete("content-security-policy-report-only");
    if (csp) headers.set(csp.name, csp.value);
    const res = NextResponse.next({ request: { headers } });
    if (csp) {
      res.headers.set(csp.name, csp.value);
      res.headers.set("Reporting-Endpoints", `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"`);
    }
    return res;
  };
  if (!isSupabaseConfigured) return next();

  let response = next();
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  if (data?.claims && (path === "/login" || path === "/register")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Conserva las cookies renovadas: si el token se refrescó, perderlas cerraría la sesión.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    ["cache-control", "expires", "pragma"].forEach((h) => {
      const v = response.headers.get(h);
      if (v) redirect.headers.set(h, v);
    });
    return redirect;
  }
  return response;
}

export const config = {
  // Los avisos de la pasarela, la conciliación y los reportes de CSP no tienen sesión: no pasan por el refresco de Supabase.
  matcher: ["/((?!api/webhooks|api/cron|api/csp-report|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
