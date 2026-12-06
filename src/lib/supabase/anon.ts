import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, isSupabaseConfigured } from "./env";

// Cliente anónimo sin cookies: para páginas públicas (/p/<slug>) que solo llaman a funciones
// públicas de la base (get_public_link). No lee ni escribe la sesión de nadie.
export function getSupabaseAnon() {
  if (!isSupabaseConfigured) return null;
  return createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
