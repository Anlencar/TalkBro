import { describe, expect, it } from "vitest";
import { friendlyError } from "@/lib/errors";
import { hasPermission, PERMISSION_LABELS, PERMISSIONS } from "@/lib/permissions";
import { parseInviteCode } from "@/lib/validation/servers";

describe("hasPermission", () => {
  it("administrator implica todas as permissões", () => {
    for (const p of PERMISSIONS) expect(hasPermission(["administrator"], p)).toBe(true);
  });

  it("verifica permissões individuais", () => {
    expect(hasPermission(["send_messages"], "send_messages")).toBe(true);
    expect(hasPermission(["send_messages"], "ban_members")).toBe(false);
    expect(hasPermission(null, "view_channel")).toBe(false);
  });

  it("toda permissão tem rótulo em português", () => {
    for (const p of PERMISSIONS) expect(PERMISSION_LABELS[p].label.length).toBeGreaterThan(0);
  });
});

describe("friendlyError", () => {
  it("traduz exceções das funções SQL", () => {
    expect(friendlyError({ code: "P0429", message: "rate_limited" })).toMatch(/rápido demais/);
    expect(friendlyError({ code: "P0001", message: "invite_invalid" })).toMatch(/expirou/);
  });

  it("traduz erros do Supabase Auth", () => {
    expect(friendlyError({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe(
      "E-mail ou senha incorretos.",
    );
  });

  it("trata violação de RLS sem expor detalhes", () => {
    expect(friendlyError({ code: "42501", message: 'new row violates row-level security policy for table "x"' })).toBe(
      "Você não tem permissão para isso.",
    );
  });

  it("usa mensagem genérica para erros desconhecidos", () => {
    expect(friendlyError({ code: "XX000", message: "internal stack trace" })).toBe("Algo deu errado. Tente novamente.");
  });
});

describe("parseInviteCode", () => {
  it("extrai o código de links e códigos puros", () => {
    expect(parseInviteCode("aB3dE7xK")).toBe("aB3dE7xK");
    expect(parseInviteCode("https://talkbro.app/invite/aB3dE7xK")).toBe("aB3dE7xK");
    expect(parseInviteCode("  talkbro.app/invite/aB3dE7xK/ ")).toBe("aB3dE7xK");
  });

  it("rejeita entradas inválidas", () => {
    expect(parseInviteCode("")).toBeNull();
    expect(parseInviteCode("a b")).toBeNull();
    expect(parseInviteCode("<script>")).toBeNull();
  });
});
