/**
 * Urdu narration for progress videos via Azure AI Speech (ADR 0004).
 * Pure helpers only; the network call lives in scripts/voiceover.ts.
 */

/** Pakistani Urdu neural voices. Asad is the default narrator. */
export const URDU_VOICES = ["ur-PK-AsadNeural", "ur-PK-UzmaNeural"] as const;
export type UrduVoice = (typeof URDU_VOICES)[number];

export const OUTPUT_FORMAT = "audio-24khz-96kbitrate-mono-mp3";

export function isUrduVoice(v: string): v is UrduVoice {
  return (URDU_VOICES as readonly string[]).includes(v);
}

const escapeXml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** SSML for one narration. Text is escaped so it can never inject markup. */
export function buildSsml(text: string, voice: UrduVoice = "ur-PK-AsadNeural"): string {
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ur-PK">` +
    `<voice name="${voice}"><prosody rate="0%">${escapeXml(text.trim())}</prosody></voice>` +
    `</speak>`
  );
}

/** Regions are short lowercase names such as "centralindia"; anything else is refused. */
export function ttsEndpoint(region: string): string {
  if (!/^[a-z0-9]{3,30}$/.test(region)) throw new Error("Invalid Azure region name");
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
}
