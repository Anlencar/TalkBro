import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validation/auth";

/**
 * Fluxo PKCE: links de e-mail (confirmação, recuperação) chegam com ?code=.
 * Funciona quando o link é aberto no mesmo navegador do cadastro.
 * Para funcionar em qualquer navegador, use os templates de e-mail com
 * token_hash apontando para /auth/confirm (veja docs/SUPABASE.md).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));
  const errorCode = searchParams.get("error_code");

  if (errorCode) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorCode)}`);
  }

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=link_invalid`);
}
