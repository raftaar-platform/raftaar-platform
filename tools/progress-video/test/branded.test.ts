import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTACT, LABELS, SOCIAL } from "../src/brand";
import { baseDuration, DURATION, SCENES } from "../src/ProgressUpdate";
import { buildProps, hasUrdu, highlightsFrom, publicHook, urduSection } from "../src/props";

const BODY = [
  "## Public update",
  "Headline: Meet the team",
  "Hook: Real people. Real numbers.",
  "CTA: WhatsApp us today",
  "- Leadership on the website",
  "- Phone and email on every page",
  "",
  "## Public update (Urdu)",
  "Headline: رفتار ایکسپریس کی ٹیم سے ملیے",
  "Hook: اصل لوگ، اصل نمبر، سیدھا رابطہ",
  "CTA: آج ہی واٹس ایپ کریں",
  "- ویب سائٹ پر ہماری لیڈرشپ کا تعارف",
  "- ہر صفحے پر کمپنی کا فون اور ای میل",
  "",
  "## Notes",
  "Hook: never public",
].join("\n");
const pr = { number: 55, title: "feat(T-097): team", body: BODY, mergedAt: "2026-11-30T13:40:00Z" };

describe("Urdu video copy (T-096)", () => {
  it("reads the Urdu section on its own, never the English one or the notes", () => {
    expect(urduSection(BODY)).toContain("رفتار ایکسپریس");
    expect(urduSection(BODY)).not.toContain("never public");
    expect(publicHook(BODY, "ur")).toBe("اصل لوگ، اصل نمبر، سیدھا رابطہ");
    expect(publicHook(BODY, "en")).toBe("Real people. Real numbers.");
    expect(highlightsFrom(BODY, "ur")).toEqual([
      "ویب سائٹ پر ہماری لیڈرشپ کا تعارف",
      "ہر صفحے پر کمپنی کا فون اور ای میل",
    ]);
  });

  it("builds Urdu props with Urdu CTA and an Urdu date", () => {
    const p = buildProps(pr, 100, 36, { done: 47, total: 136 }, "ur");
    expect(p.lang).toBe("ur");
    expect(p.headline).toBe("رفتار ایکسپریس کی ٹیم سے ملیے");
    expect(p.cta).toBe("آج ہی واٹس ایپ کریں");
    expect(p.dateLabel).toMatch(/نومبر/);
    expect(buildProps(pr, 100, 36).lang).toBe("en");
  });

  it("only makes an Urdu video when the PR has Urdu headline, hook and a bullet", () => {
    expect(hasUrdu(BODY)).toBe(true);
    expect(hasUrdu("## Public update\nHook: x\n- y")).toBe(false);
    expect(hasUrdu("## Public update (Urdu)\nHeadline: سرخی\n- نکتہ")).toBe(false);
  });

  it("falls back to an Urdu call to action when the PR has none", () => {
    const noCta = BODY.replace("CTA: آج ہی واٹس ایپ کریں\n", "");
    expect(buildProps({ ...pr, body: noCta }, 1, 36, undefined, "ur").cta).toBe(
      "اپڈیٹ نمبر 37 کے لیے فالو کریں",
    );
  });
});

describe("branding and contacts (T-096)", () => {
  it("shows the same phone and email as the website", () => {
    const web = readFileSync(join(__dirname, "../../../apps/web/lib/public/contact.ts"), "utf8");
    expect(web).toContain(`phoneDisplay: "${CONTACT.phoneDisplay}"`);
    expect(web).toContain(`email: "${CONTACT.email}"`);
  });

  it("lists the five social platforms by name and labels both languages", () => {
    expect([...SOCIAL].sort()).toEqual(["Facebook", "Instagram", "LinkedIn", "TikTok", "YouTube"]);
    expect(Object.keys(LABELS.en).sort()).toEqual(Object.keys(LABELS.ur).sort());
    expect(LABELS.ur.update(36)).toBe("اپڈیٹ نمبر 36");
    expect(LABELS.ur.progress(47, 136)).toBe("پلیٹ فارم کے 136 میں سے 47 کام مکمل");
  });

  it("keeps the outro long enough to read and grows by one beat per highlight", () => {
    expect(SCENES.outro).toBeGreaterThanOrEqual(6 * 30);
    expect(baseDuration(3)).toBe(DURATION);
    expect(baseDuration(4) - baseDuration(3)).toBe(SCENES.beat);
    expect(baseDuration(0)).toBe(baseDuration(1));
    expect(baseDuration(9)).toBe(baseDuration(4));
  });
});

describe("music library (founder, 30 Nov 2026)", () => {
  it("never contains the removed WhatsApp audio or any file named like a voice note", async () => {
    const { readdirSync } = await import("node:fs");
    const { BANNED_AUDIO, MUSIC_LIBRARY, musicFor } = await import("../src/props");
    const files = readdirSync(join(__dirname, "../public/music"));
    for (const name of [...files, ...MUSIC_LIBRARY.map((t) => t.file)]) {
      for (const bad of BANNED_AUDIO) expect(name.toLowerCase()).not.toContain(bad);
    }
    for (let n = 1; n <= 200; n++) expect(musicFor(n).file).not.toContain("short-jingle");
    expect(MUSIC_LIBRARY.every((t) => files.includes(t.file.replace("music/", "")))).toBe(true);
  });
});
