/**
 * Adds Urdu narration to out/props.json when the PR has a "Voiceover:" line and the
 * Azure key is available (GitHub secrets AZURE_SPEECH_KEY, AZURE_SPEECH_REGION).
 * Without either, the video renders with music only. The key is never logged.
 *   Optional: VOICE (ur-PK-AsadNeural | ur-PK-UzmaNeural)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProgressProps } from "../src/props.ts";
import { buildSsml, isUrduVoice, OUTPUT_FORMAT, ttsEndpoint } from "../src/voice.ts";

const dir = join(import.meta.dirname, "..");
const propsPath = join(dir, "out/props.json");
const props = JSON.parse(readFileSync(propsPath, "utf8")) as ProgressProps;

const key = process.env.AZURE_SPEECH_KEY ?? "";
const region = process.env.AZURE_SPEECH_REGION ?? "";
const voice = process.env.VOICE ?? "ur-PK-AsadNeural";

function done(msg: string): never {
  process.stdout.write(msg + "\n");
  process.exit(0);
}

if (!props.voiceoverText) done("No voiceover text in the PR: music only.");
if (!key || !region) done("Azure Speech key not configured: music only.");
if (!isUrduVoice(voice)) done(`Unknown voice ${voice}: music only.`);

const res = await fetch(ttsEndpoint(region), {
  method: "POST",
  headers: {
    "Ocp-Apim-Subscription-Key": key,
    "Content-Type": "application/ssml+xml",
    "X-Microsoft-OutputFormat": OUTPUT_FORMAT,
    "User-Agent": "raftaar-progress-video",
  },
  body: buildSsml(props.voiceoverText, voice),
});
if (!res.ok) {
  // Fail the job: a configured voice that silently disappears would go unnoticed.
  process.stderr.write(`Azure Speech returned HTTP ${res.status}\n`);
  process.exit(1);
}
const file = `voice/update-${props.updateNumber}.mp3`;
mkdirSync(join(dir, "public/voice"), { recursive: true });
writeFileSync(join(dir, "public", file), Buffer.from(await res.arrayBuffer()));
writeFileSync(propsPath, JSON.stringify({ ...props, voiceoverFile: file }, null, 2));
done(`Narration ready (${voice}).`);
