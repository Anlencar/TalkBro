import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, safeNextPath, usernameSchema } from "@/lib/validation/auth";

describe("usernameSchema", () => {
  it("aceita nomes válidos", () => {
    for (const name of ["bro", "talk_bro", "Pinguim.Rei", "user123"]) {
      expect(usernameSchema.safeParse(name).success).toBe(true);
    }
  });

  it("rejeita nomes curtos, longos ou com caracteres proibidos", () => {
    for (const name of ["ab", "a".repeat(33), "com espaço", "emoji😀", "<script>", "nome@x"]) {
      expect(usernameSchema.safeParse(name).success).toBe(false);
    }
  });
});

describe("registerSchema", () => {
  const base = {
    username: "talkbro",
    displayName: "Talk Bro",
    email: "Bro@Example.com",
    password: "Senha123",
    confirmPassword: "Senha123",
  };

  it("aceita um cadastro válido e normaliza o e-mail", () => {
    const r = registerSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBe("bro@example.com");
  });

  it("exige senha forte", () => {
    expect(registerSchema.safeParse({ ...base, password: "fraca", confirmPassword: "fraca" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "semnumero", confirmPassword: "semnumero" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "SEMMINUSC1", confirmPassword: "SEMMINUSC1" }).success).toBe(false);
  });

  it("exige confirmação igual", () => {
    const r = registerSchema.safeParse({ ...base, confirmPassword: "Outra123" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.path).toEqual(["confirmPassword"]);
  });
});

describe("loginSchema", () => {
  it("rejeita e-mail inválido e senha vazia", () => {
    expect(loginSchema.safeParse({ email: "nao-e-email", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });
});

describe("safeNextPath (proteção contra open redirect)", () => {
  it("mantém caminhos internos", () => {
    expect(safeNextPath("/servers/abc")).toBe("/servers/abc");
    expect(safeNextPath("/invite/xyz?x=1")).toBe("/invite/xyz?x=1");
  });

  it("bloqueia URLs externas e protocol-relative", () => {
    expect(safeNextPath("https://evil.com")).toBe("/home");
    expect(safeNextPath("//evil.com")).toBe("/home");
    expect(safeNextPath("/\\evil.com")).toBe("/home");
    expect(safeNextPath(null)).toBe("/home");
  });
});
