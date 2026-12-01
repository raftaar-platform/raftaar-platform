import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkShortFile,
  SHORT_MIN,
  shortSegments,
  shortTiming,
  type ShortFile,
} from "../src/shorts";
import { VOICE_LEAD, VOICE_TAIL } from "../src/timeline";

const dir = join(import.meta.dirname, "../content/shorts");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const load = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8")) as ShortFile;

describe("hard question scripts", () => {
  it.each(files)("%s is complete in both languages", (f) => {
    expect(checkShortFile(load(f))).toEqual([]);
  });

  it("numbers and slugs are unique", () => {
    const all = files.map(load);
    expect(new Set(all.map((s) => s.number)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.slug)).size).toBe(all.length);
  });

  it("never shows a personal number or code words", () => {
    for (const f of files) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(text).not.toMatch(/03\d{2}[ -]?\d{7}/); // phone numbers come from the brand card only
      expect(text.toLowerCase()).not.toMatch(/supabase|sql|api key|github/);
    }
  });

  it("rejects incomplete scripts", () => {
    expect(checkShortFile({ slug: "Bad Slug", number: 0 })).toContain(
      "slug must be lower-case words with dashes",
    );
  });
});

describe("short timing", () => {
  const s = load(files[0] ?? "").en;
  it("uses the minimum scene lengths without a voice", () => {
    const t = shortTiming(s);
    expect(t.scenes).toHaveLength(2 + s.steps.length + 2);
    expect(t.total).toBe(
      SHORT_MIN.question +
        SHORT_MIN.pain +
        s.steps.length * SHORT_MIN.step +
        SHORT_MIN.proof +
        SHORT_MIN.cta,
    );
  });

  it("stretches each scene to its own line", () => {
    const segs = shortSegments(s).map((x) => ({
      ...x,
      file: "v.mp3",
      frames: x.scene === "pain" ? 300 : 30,
    }));
    const t = shortTiming(s, segs);
    expect(t.scenes[1]?.frames).toBe(VOICE_LEAD + 300 + VOICE_TAIL);
    expect(t.scenes[0]?.frames).toBe(SHORT_MIN.question);
  });

  it("speaks exactly what is shown", () => {
    const segs = shortSegments(s);
    expect(segs[0]?.text).toBe(s.question);
    expect(segs.filter((x) => x.scene === "step").map((x) => x.text)).toEqual([...s.steps]);
  });
});
