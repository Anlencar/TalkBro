import { describe, expect, it } from "vitest";
import { encodeServerEmojis } from "@/lib/chat/emojis";
import { tokenize } from "@/lib/chat/format";
import { boostLevel, findPackage, formatBRL, frameSrc, isCreatorFrame, isPremiumActive, visibleItem } from "@/lib/shop";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("emojis de servidor", () => {
  it("converte :nome: em <:nome:id> só para emojis do servidor", () => {
    const emojis = [{ id: ID, name: "pinguim" }];
    expect(encodeServerEmojis("oi :pinguim: e :outro:", emojis)).toBe(`oi <:pinguim:${ID}> e :outro:`);
    expect(encodeServerEmojis(":Pinguim:", emojis)).toBe(`<:pinguim:${ID}>`);
    expect(encodeServerEmojis(`já <:pinguim:${ID}>`, emojis)).toBe(`já <:pinguim:${ID}>`);
  });

  it("tokeniza <:nome:id> como emoji com a imagem do bucket", () => {
    const t = tokenize(`a <:pinguim:${ID}>`);
    expect(t.length).toBe(2);
    expect(t[1]!.type).toBe("emoji");
    expect((t[1] as { src: string }).src).toMatch(new RegExp(`/storage/v1/object/public/emojis/${ID}$`));
  });

  it("não aceita id inválido", () => {
    expect(tokenize("<:pinguim:123>")).toEqual([{ type: "text", value: "<:pinguim:123>" }]);
  });
});

describe("economia", () => {
  it("níveis de impulso", () => {
    expect(boostLevel(0)).toBe(0);
    expect(boostLevel(2)).toBe(1);
    expect(boostLevel(6)).toBe(1);
    expect(boostLevel(7)).toBe(2);
    expect(boostLevel(14)).toBe(3);
  });

  it("pacotes têm preço em centavos e moedas", () => {
    const p = findPackage("p1200")!;
    expect(p.coins + p.bonus).toBe(1200);
    expect(formatBRL(p.priceCents).replace(/\s/g, " ")).toBe("R$ 39,90");
    expect(findPackage("hack")).toBe(undefined);
  });

  it("itens do Imperador somem quando a assinatura vence", () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();
    expect(isPremiumActive(future)).toBe(true);
    expect(isPremiumActive(past)).toBe(false);
    expect(visibleItem("name_ouro", past)).toBeNull();
    expect(visibleItem("name_ouro", future)).toBe("name_ouro");
    expect(visibleItem("deco_gelo", null)).toBe("deco_gelo");
    expect(visibleItem("nao_existe", future)).toBeNull();
  });
});

describe("molduras de criador", () => {
  it("aceita ids de moldura de criador e recusa ids estranhos", () => {
    const id = "ugc_0123456789abcdef0123456789abcdef";
    expect(isCreatorFrame(id)).toBe(true);
    expect(visibleItem(id, null)).toBe(id);
    expect(isCreatorFrame("ugc_../../hack")).toBe(false);
    expect(visibleItem("ugc_123", null)).toBeNull();
    expect(frameSrc(id)).toMatch(/\/storage\/v1\/object\/public\/frames\/ugc_[0-9a-f]{32}$/);
  });
});
