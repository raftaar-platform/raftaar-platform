import { describe, expect, it } from "vitest";
import { DURATION, durationFor, FPS, VOICE_START } from "../src/ProgressUpdate";
import { buildProps, MAX_VOICEOVER, publicCta, publicHook, publicVoiceover } from "../src/props";
import { buildSsml, isUrduVoice, ttsEndpoint } from "../src/voice";

const body = (lines: string[]) =>
  ["## Public update", ...lines, "## Notes", "Hook: not public"].join("\n");
const pr = (b: string) => ({
  number: 9,
  title: "feat: T-025 pricing",
  body: b,
  mergedAt: "2026-11-29T18:00:00Z",
});

describe("hook and call to action", () => {
  it("reads Hook and CTA only from the public section", () => {
    const b = body([
      "Headline: Prices that stay put",
      "Hook: Ever paid more than quoted?",
      "CTA: Follow to see update 10",
    ]);
    expect(publicHook(b)).toBe("Ever paid more than quoted?");
    expect(publicCta(b)).toBe("Follow to see update 10");
    expect(publicHook("Hook: outside the section")).toBeNull();
  });

  it("falls back to the headline and a follow prompt", () => {
    const p = buildProps(pr(body(["Headline: Prices that stay put"])), 10, 9);
    expect(p.hook).toBe("Prices that stay put");
    expect(p.cta).toBe("Follow for update #10");
  });

  it("blocks unsafe hooks like any other public copy", () => {
    expect(publicHook(body(["Hook: We rotated the api key today"]))).toBeNull();
  });

  it("carries platform progress, never negative", () => {
    const p = buildProps(pr(body(["- x line here"])), 10, 9, { done: 15, total: 118 });
    expect([p.tasksDone, p.tasksTotal]).toEqual([15, 118]);
    expect(buildProps(pr(""), 1, 1, { done: -3, total: 5 }).tasksDone).toBe(0);
  });
});

describe("Urdu voiceover", () => {
  it("takes the Voiceover line as written, in Urdu script", () => {
    const text = "رفتار ایکسپریس میں اب بک شدہ پارسل کی قیمت کبھی نہیں بدلے گی۔";
    expect(publicVoiceover(body([`Voiceover: ${text}`]))).toBe(text);
  });

  it("drops narration that is too long instead of cutting a sentence", () => {
    expect(publicVoiceover(body([`Voiceover: ${"ا".repeat(MAX_VOICEOVER + 1)}`]))).toBe("");
  });

  it("drops unsafe narration", () => {
    expect(publicVoiceover(body(["Voiceover: Our supabase password was changed today"]))).toBe("");
  });

  it("starts with no voice file; the voice step adds it", () => {
    expect(
      buildProps(pr(body(["Voiceover: سلام، یہ اپڈیٹ نمبر نو ہے"])), 1, 9).voiceoverFile,
    ).toBeNull();
  });

  it("escapes text so it cannot inject SSML", () => {
    const ssml = buildSsml(`قیمت <break time="9s"/> & "ٹیکس"`);
    expect(ssml).toContain("&lt;break");
    expect(ssml).toContain("&amp;");
    expect(ssml).not.toContain('<break time="9s"/>');
    expect(ssml).toContain('xml:lang="ur-PK"');
    expect(ssml).toContain('name="ur-PK-AsadNeural"');
  });

  it("only allows Pakistani Urdu voices and sane region names", () => {
    expect(isUrduVoice("ur-PK-UzmaNeural")).toBe(true);
    expect(isUrduVoice("en-US-JennyNeural")).toBe(false);
    expect(ttsEndpoint("centralindia")).toBe(
      "https://centralindia.tts.speech.microsoft.com/cognitiveservices/v1",
    );
    expect(() => ttsEndpoint("evil.example.com/x")).toThrow();
  });

  it("stretches the video for long narration but never shortens it", () => {
    expect(durationFor(5)).toBe(DURATION);
    const long = durationFor(20);
    expect(long).toBe(VOICE_START + 20 * FPS + FPS);
    expect(long).toBeGreaterThan(DURATION);
  });
});
