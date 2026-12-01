/**
 * Adds narration to out/props.json when the PR has a "Voiceover:" line (ADR 0004, ADR 0010).
 * Providers are tried in order with fallback: Azure AI Speech, Google Gemini, ElevenLabs.
 * Keys come only from GitHub secrets and are never logged.
 *   AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (optional VOICE)
 *   GEMINI_API_KEY (optional GEMINI_TTS_MODEL, GEMINI_VOICE)
 *   ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID (optional ELEVENLABS_MODEL)
 *   Optional TTS_ORDER, e.g. "gemini,azure"
 *   Optional PROPS: the props file to narrate (default out/props.json); run once per language.
 * No provider configured: music only. Providers configured but all failing: the job fails,
 * so a silent video is never posted by mistake.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProgressProps } from "../src/props.ts";
import { providersFromEnv, synthesize } from "../src/tts.ts";

const dir = join(import.meta.dirname, "..");
const propsPath = join(dir, process.env.PROPS ?? "out/props.json");
const props = JSON.parse(readFileSync(propsPath, "utf8")) as ProgressProps;

function done(msg: string): never {
  process.stdout.write(msg + "\n");
  process.exit(0);
}

if (!props.voiceoverText) done("No narration text: music only.");

const lang = props.lang === "ur" ? "ur" : "en";
const result = await synthesize(props.voiceoverText, lang, providersFromEnv(process.env), fetch);
// Recorded for the release notes, so anyone can see which voice was used.
const record = (who: string) => writeFileSync(join(dir, `out/voice-${lang}.txt`), who + "\n");

if (result.kind === "none-configured") {
  record("none (music only)");
  done("No voice provider configured: music only.");
}
if (result.kind === "all-failed") {
  process.stderr.write(`All voice providers failed: ${result.failures.join("; ")}\n`);
  process.exit(1);
}
for (const f of result.failures) process.stdout.write(`Fallback used after ${f}\n`);

const file = `voice/update-${props.updateNumber}-${lang}.${result.audio.ext}`;
mkdirSync(join(dir, "public/voice"), { recursive: true });
writeFileSync(join(dir, "public", file), result.audio.bytes);
writeFileSync(propsPath, JSON.stringify({ ...props, voiceoverFile: file }, null, 2));
record(result.provider);
done(`Narration ready (${lang}, ${result.provider}).`);
