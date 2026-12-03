import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { beatFrames, checkPromoFile, type PromoFile, promoTiming, unvoiced } from "../src/promo.ts";

const dir = join(import.meta.dirname, "../content/promos");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("promo scripts", () => {
  it.each(files)("%s is valid", (f) => {
    expect(checkPromoFile(JSON.parse(readFileSync(join(dir, f), "utf8")))).toEqual([]);
  });

  it("refuses bad scripts", () => {
    const ok: PromoFile = {
      slug: "x-y",
      title: "Test",
      musicFile: "music/a.mp3",
      beats: [
        { kind: "title", big: "ONE" },
        { kind: "title", big: "TWO" },
        { kind: "end", big: "FOLLOW" },
      ],
    };
    expect(checkPromoFile(ok)).toEqual([]);
    expect(checkPromoFile({ ...ok, slug: "Bad Slug" })).toContain("slug");
    expect(checkPromoFile({ ...ok, beats: ok.beats.slice(0, 2) })[0]).toMatch(/beats/);
    const bad = checkPromoFile({
      ...ok,
      beats: [
        { kind: "screen", big: "X" },
        { kind: "title", big: "HELLO", accent: "BYE", voice: "hello" },
        { kind: "title", big: "END" },
      ],
    });
    expect(bad).toEqual(
      expect.arrayContaining([
        "beat 1: screen",
        "beat 2: accent must be a word of big",
        "beat 2: voice must be Urdu script",
        "last beat must be end or logo",
      ]),
    );
  });
});

describe("promo timing", () => {
  it("lasts as long as the voice, never shorter than the minimum", () => {
    expect(beatFrames({ kind: "title", big: "A" }, 0)).toBe(60);
    expect(beatFrames({ kind: "title", big: "A" }, 120)).toBe(140);
    expect(beatFrames({ kind: "flash", big: "A", min: 30 }, 0)).toBe(30);
    const f: PromoFile = {
      slug: "t",
      title: "Test",
      musicFile: "music/a.mp3",
      beats: [
        { kind: "title", big: "A" },
        { kind: "end", big: "B" },
      ],
    };
    const t = promoTiming(unvoiced(f));
    expect(t.starts).toEqual([0, 60]);
    expect(t.total).toBe(180);
  });
});
