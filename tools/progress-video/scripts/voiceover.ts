/**
 * Adds narration to out/props.json when the PR has a "Voiceover:" line (ADR 0004, ADR 0010).
 * Providers are tried in order with fallback: Azure AI Speech, Google Gemini, ElevenLabs.
 * Keys come only from GitHub secrets and are never logged.
 *   AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (optional VOICE)
 *   GEMINI_API_KEY (optional GEMINI_TTS_MODEL, GEMINI_VOICE)
 *   ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID (optional ELEVENLABS_MODEL)
 *   Optional TTS_ORDER, e.g. "gemini,azure"
 * No provider configured: music only. Providers configured but all failing: the job fails,
 * so a silent video is never posted by mistake.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProgressProps } from "../src/props.ts";
import { providersFromEnv, synthesize } from "../src/tts.ts";

const dir = join(import.meta.dirname, "..");
const propsPath = join(dir, "out/props.json");
const props = JSON.parse(readFileSync(propsPath, "utf8")) as ProgressProps;

function done(msg: string): never {
  process.stdout.write(msg + "\n");
  process.exit(0);
}

if (!props.voiceoverText) done("No voiceover text in the PR: music only.");

const result = await synthesize(props.voiceoverText, providersFromEnv(process.env), fetch);

if (result.kind === "none-configured") done("No voice provider configured: music only.");
if (result.kind === "all-failed") {
  process.stderr.write(`All voice providers failed: ${result.failures.join("; ")}\n`);
  process.exit(1);
}
for (const f of result.failures) process.stdout.write(`Fallback used after ${f}\n`);

const file = `voice/update-${props.updateNumber}.${result.audio.ext}`;
mkdirSync(join(dir, "public/voice"), { recursive: true });
writeFileSync(join(dir, "public", file), result.audio.bytes);
writeFileSync(propsPath, JSON.stringify({ ...props, voiceoverFile: file }, null, 2));
done(`Narration ready (${result.provider}).`);
