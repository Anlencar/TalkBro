import { describe, expect, it } from "vitest";
import { compactAnim, DEFAULT_ANIM, sanitizeAnim, sanitizeMeta } from "@/lib/creator-anim";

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
