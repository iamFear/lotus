import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSupabaseServer } from "@/lib/supabase/server";

/** Sesión del comercio para Server Components y acciones. Sin sesión válida redirige a /login. */
export async function requireMerchant() {
  const sb = await getSupabaseServer();
  if (!sb) redirect("/login");
  const { data } = await sb.auth.getUser(); // valida contra Auth, no solo la cookie
  if (!data.user) redirect("/login");
  const { data: p } = await sb
    .from("profiles")
    .select("first_name, last_name, business_name")
    .eq("id", data.user.id)
    .maybeSingle();
  const business = p?.business_name || [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "Mi negocio";
  return { sb, userId: data.user.id, business };
}

/** Origen público para mostrar y copiar links (sale de la petición, no se usa para decidir nada). */
export async function publicOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
