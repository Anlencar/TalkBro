import { describe, expect, it } from "vitest";
import { compactAnim, DEFAULT_ANIM, keyframesCss, sanitizeAnim, sanitizeKeys, sanitizeLayers, sanitizeMeta } from "@/lib/creator-anim";

describe("animações de criadores", () => {
  it("limita números e ignora texto perigoso", () => {
    const a = sanitizeAnim({ spin: 999, pulse: -5, glow: "50", glowColor: "red;background:url(x)", blend: "difference", hue: 3 });
    expect(a.spin).toBe(60);
    expect(a.pulse).toBe(0);
    expect(a.glow).toBe(24);
    expect(a.glowColor).toBe(DEFAULT_ANIM.glowColor);
    expect(a.blend).toBe("normal");
    expect(a.hue).toBe(3);
  });

  it("aceita lixo sem quebrar", () => {
    expect(sanitizeAnim(null)).toEqual(DEFAULT_ANIM);
    expect(sanitizeAnim([1, 2])).toEqual(DEFAULT_ANIM);
    expect(sanitizeMeta({ media: "exe" }).media).toBe("image");
    expect(sanitizeMeta({ media: "video" }).media).toBe("video");
  });

  it("guarda só o que mudou", () => {
    expect(compactAnim({ ...DEFAULT_ANIM, spin: 8 })).toEqual({ spin: 8 });
    expect(compactAnim(DEFAULT_ANIM)).toEqual({});
  });
});

describe("linha do tempo (keyframes)", () => {
  it("limita valores, ordena e corta em 8 pontos", () => {
    const keys = sanitizeKeys([
      { t: 100, x: 999, y: -999, s: 10, r: 5000, o: 3 },
      { t: 0, x: 1, y: 2, s: 1, r: 0, o: 1 },
      ...Array.from({ length: 20 }, (_, i) => ({ t: i })),
    ]);
    expect(keys.length).toBe(8);
    expect(keys[0]!.t).toBe(0);
    const last = sanitizeKeys([{ t: 100, x: 999, y: -999, s: 10, r: 5000, o: 3 }])[0]!;
    expect(last).toEqual({ t: 100, x: 50, y: -50, s: 3, r: 720, o: 1 });
  });

  it("gera CSS só com números e nome estável", () => {
    const keys = sanitizeKeys([
      { t: 0, x: "1;}body{display:none", y: 0, s: 1, r: 0, o: 1 },
      { t: 100, x: 5, y: 0, s: 1, r: 90, o: 1 },
    ]);
    const a = keyframesCss(keys)!;
    const b = keyframesCss(keys)!;
    expect(a.name).toBe(b.name);
    expect(/^@keyframes tbk-[0-9a-z]+\{[0-9a-z%{}():;,. -]+\}$/.test(a.css)).toBe(true);
    expect(a.css.includes("body")).toBe(false);
    expect(keyframesCss(keys.slice(0, 1))).toBeNull();
  });

  it("camadas: limita quantidade, números e n repetido", () => {
    const l = sanitizeLayers([
      { n: 1, x: 999, y: -999, size: 9, r: 5000, o: 7, spin: -3, label: "x".repeat(99), front: false, keys: [{ t: 0 }, { t: 100, s: 99 }] },
      { n: 1, x: 0 },
      { n: 9 },
      { n: 0 },
      "lixo",
      { n: 2, label: 123 },
    ]);
    expect(l.map((i) => i.n)).toEqual([1, 5]);
    expect(l[0]!.x).toBe(60);
    expect(l[0]!.y).toBe(-60);
    expect(l[0]!.size).toBe(1.5);
    expect(l[0]!.r).toBe(360);
    expect(l[0]!.o).toBe(1);
    expect(l[0]!.spin).toBe(0);
    expect(l[0]!.label.length).toBe(30);
    expect(l[0]!.front).toBe(false);
    expect(l[0]!.keys[1]!.s <= 3).toBe(true);
    expect(sanitizeLayers(Array.from({ length: 9 }, (_, i) => ({ n: i + 1 }))).length).toBe(5);
    expect(sanitizeLayers("x")).toEqual([]);
    expect(sanitizeAnim({ layers: [{ n: 3 }] }).layers[0]!.n).toBe(3);
  });
});
