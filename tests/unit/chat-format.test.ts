import { describe, expect, it } from "vitest";
import { checkFile, compareMessages, encodeMentions, isGrouped, safeFileName, tokenize } from "@/lib/chat/format";

const ANA = "11111111-1111-1111-1111-111111111111";
const BETO = "22222222-2222-2222-2222-222222222222";
const users = [
  { id: ANA, username: "ana" },
  { id: BETO, username: "Beto.Gamer" },
];

describe("encodeMentions", () => {
  it("converte @usuario conhecido em <@uuid>", () => {
    expect(encodeMentions("oi @ana tudo bem?", users)).toBe(`oi <@${ANA}> tudo bem?`);
    expect(encodeMentions("@beto.gamer, bora?", users)).toBe(`<@${BETO}>, bora?`);
  });

  it("ignora usuários desconhecidos, e-mails e @todos", () => {
    expect(encodeMentions("fala @fulano", users)).toBe("fala @fulano");
    expect(encodeMentions("email ana@ana.com", users)).toBe("email ana@ana.com");
    expect(encodeMentions("@todos atenção", users)).toBe("@todos atenção");
  });
});

describe("tokenize (renderização segura)", () => {
  it("separa texto, menções e links", () => {
    const t = tokenize(`olha <@${ANA}> em https://talkbro.app/x.`);
    expect(t).toEqual([
      { type: "text", value: "olha " },
      { type: "mention", userId: ANA },
      { type: "text", value: " em " },
      { type: "link", href: "https://talkbro.app/x", value: "https://talkbro.app/x" },
      { type: "text", value: "." },
    ]);
  });

  it("não transforma javascript: nem HTML em link", () => {
    const t = tokenize('<script>alert(1)</script> javascript:alert(1) <img src=x onerror="y">');
    expect(t.every((x) => x.type === "text")).toBe(true);
  });
});

describe("checkFile", () => {
  it("aceita tipos permitidos e recusa o resto", () => {
    expect(checkFile({ name: "a.png", size: 10, type: "image/png" }).ok).toBe(true);
    expect(checkFile({ name: "a.exe", size: 10, type: "application/x-msdownload" }).ok).toBe(false);
    expect(checkFile({ name: "a.html", size: 10, type: "text/html" }).ok).toBe(false);
  });

  it("recusa arquivos vazios ou maiores que 25 MB", () => {
    expect(checkFile({ name: "a.png", size: 0, type: "image/png" }).ok).toBe(false);
    expect(checkFile({ name: "a.png", size: 26 * 1024 * 1024, type: "image/png" }).ok).toBe(false);
  });
});

describe("safeFileName", () => {
  it("remove barras, acentos e espaços", () => {
    expect(safeFileName("../../Foto de férias.png")).toBe("Foto-de-ferias.png");
    expect(safeFileName("///")).toBe("arquivo");
  });
});

describe("agrupamento e ordem", () => {
  it("agrupa mensagens do mesmo autor em até 5 minutos", () => {
    const a = { author_id: ANA, created_at: "2026-11-27T10:00:00Z" };
    expect(isGrouped(a, { author_id: ANA, created_at: "2026-11-27T10:04:00Z" })).toBe(true);
    expect(isGrouped(a, { author_id: ANA, created_at: "2026-11-27T10:06:00Z" })).toBe(false);
    expect(isGrouped(a, { author_id: BETO, created_at: "2026-11-27T10:01:00Z" })).toBe(false);
  });

  it("ordena por data e desempata pelo id", () => {
    const list = [
      { id: "b", created_at: "2026-11-27T10:00:00Z" },
      { id: "a", created_at: "2026-11-27T10:00:00Z" },
      { id: "c", created_at: "2026-11-27T09:00:00Z" },
    ].sort(compareMessages);
    expect(list.map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
});

describe("emojis do TalkBro", () => {
  it("reconhece :tb_*: conhecidos e ignora desconhecidos", () => {
    expect(tokenize("oi :tb_rindo: e :tb_nao_existe:")).toEqual([
      { type: "text", value: "oi " },
      { type: "emoji", code: "tb_rindo", src: "/images/emojis/tb_rindo.png" },
      { type: "text", value: " e " },
      { type: "text", value: ":tb_nao_existe:" },
    ]);
  });
});
