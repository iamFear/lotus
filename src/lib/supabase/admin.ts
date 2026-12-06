import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

// Cliente con la service role: salta RLS. SOLO para el servidor y solo para lo que el cliente nunca
// debe poder hacer (registrar pagos, B-03). La llave vive en SUPABASE_SERVICE_ROLE_KEY, sin prefijo
// NEXT_PUBLIC_. Sin ella, el checkout público se desactiva con un mensaje claro (no falla a medias).
export function getSupabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
