// Variables públicas de Supabase. Solo URL y llave publicable (segura para el navegador).
// La service role NUNCA va aquí: solo en código de servidor y sin prefijo NEXT_PUBLIC_.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

export const isSupabaseConfigured = !!SUPABASE_URL && !!SUPABASE_PUBLIC_KEY;
