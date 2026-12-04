import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/validation";

// Destino del enlace del correo de confirmación. Solo flujo PKCE (?code=): el código se canjea con
// el verificador guardado en una cookie del mismo navegador que hizo el registro, lo que impide
// que un tercero inicie en la víctima una sesión de la cuenta del atacante. No se acepta
// `token_hash` a propósito (no está ligado al navegador).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const supabase = await getSupabaseServer();

  if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL("/login?error=confirmacion", origin));
}
