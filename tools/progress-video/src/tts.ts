/**
 * Text-to-speech providers for video narration, tried in order with fallback (ADR 0010).
 * Each provider only builds its HTTP request and decodes its response, so the logic is
 * unit tested without network access. The fetch loop lives in `synthesize`, which takes
 * `fetch` as a parameter.
 */
import { buildSsml, isUrduVoice, OUTPUT_FORMAT, ttsEndpoint } from "./voice.ts";

export type ProviderId = "azure" | "gemini" | "elevenlabs";

export interface TtsRequest {
  readonly url: string;
  readonly init: RequestInit;
}

export interface TtsAudio {
  readonly bytes: Uint8Array;
  /** File extension the renderer should use: "mp3" or "wav". */
  readonly ext: "mp3" | "wav";
}

export type SpeechLang = "en" | "ur";

export interface TtsProvider {
  readonly id: ProviderId;
  /** null when the provider has no key, or cannot speak this language, so it is skipped. */
  request(text: string, lang: SpeechLang): TtsRequest | null;
  decode(res: Response): Promise<TtsAudio>;
}

export type Env = Readonly<Record<string, string | undefined>>;

const mp3 = async (res: Response): Promise<TtsAudio> => ({
  bytes: new Uint8Array(await res.arrayBuffer()),
  ext: "mp3",
});

/** Azure AI Speech, Pakistani Urdu neural voices (ADR 0004). Urdu only. */
export function azureProvider(env: Env): TtsProvider {
  return {
    id: "azure",
    request(text, lang) {
      if (lang !== "ur") return null;
      const key = env.AZURE_SPEECH_KEY ?? "";
      const region = env.AZURE_SPEECH_REGION ?? "";
      const voice = env.VOICE ?? "ur-PK-AsadNeural";
      if (!key || !region || !isUrduVoice(voice)) return null;
      return {
        url: ttsEndpoint(region),
        init: {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": key,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": OUTPUT_FORMAT,
            "User-Agent": "raftaar-progress-video",
          },
          body: buildSsml(text, voice),
        },
      };
    },
    decode: mp3,
  };
}

/** Spoken style for Gemini; the text after it is read exactly. */
export const GEMINI_STYLE: Readonly<Record<SpeechLang, string>> = {
  ur: "Read this aloud in a warm, confident Pakistani Urdu voice, like a short brand announcement:",
  en: "Read this aloud in a warm, confident voice with a light Pakistani English accent, like a short brand announcement:",
};

export const GEMINI_DEFAULT_MODEL = "gemini-2.5-flash-preview-tts";
const GEMINI_SAMPLE_RATE = 24_000;

/** Google Gemini speech generation (Google AI Studio key). Returns raw 16-bit PCM. */
export function geminiProvider(env: Env): TtsProvider {
  return {
    id: "gemini",
    request(text, lang) {
      const key = env.GEMINI_API_KEY ?? "";
      if (!key) return null;
      const model = env.GEMINI_TTS_MODEL ?? GEMINI_DEFAULT_MODEL;
      if (!/^[a-z0-9.-]{3,60}$/.test(model)) throw new Error("Invalid Gemini model name");
      const voice = env.GEMINI_VOICE ?? "Charon";
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        init: {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${GEMINI_STYLE[lang]}\n${text.trim()}` }],
              },
            ],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
            },
          }),
        },
      };
    },
    async decode(res) {
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[];
      };
      const data = json.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!data) throw new Error("Gemini returned no audio");
      return { bytes: pcmToWav(Buffer.from(data, "base64"), GEMINI_SAMPLE_RATE), ext: "wav" };
    },
  };
}

/** ElevenLabs. Needs a voice id from the founder's ElevenLabs account. */
export function elevenLabsProvider(env: Env): TtsProvider {
  return {
    id: "elevenlabs",
    request(text, lang) {
      const key = env.ELEVENLABS_API_KEY ?? "";
      const voiceId = env.ELEVENLABS_VOICE_ID ?? "";
      if (!key || !/^[A-Za-z0-9]{10,40}$/.test(voiceId)) return null;
      return {
        url: `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
        init: {
          method: "POST",
          headers: { "xi-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text.trim(),
            model_id: env.ELEVENLABS_MODEL ?? "eleven_v3",
            language_code: lang,
          }),
        },
      };
    },
    decode: mp3,
  };
}

const FACTORIES = {
  azure: azureProvider,
  gemini: geminiProvider,
  elevenlabs: elevenLabsProvider,
} as const;

/** Provider order from TTS_ORDER (comma separated); default Azure, then Gemini, then ElevenLabs. */
export function providersFromEnv(env: Env): TtsProvider[] {
  const order = (env.TTS_ORDER ?? "azure,gemini,elevenlabs")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is ProviderId => s in FACTORIES);
  return [...new Set(order)].map((id) => FACTORIES[id](env));
}

/** Wraps mono 16-bit little-endian PCM in a WAV header. */
export function pcmToWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([header, Buffer.from(pcm)]));
}

export type SynthResult =
  | {
      readonly kind: "ok";
      readonly provider: ProviderId;
      readonly audio: TtsAudio;
      readonly failures: string[];
    }
  | { readonly kind: "none-configured" }
  | { readonly kind: "all-failed"; readonly failures: string[] };

/** Busy answers worth waiting for: rate limit and temporary overload. */
const RETRYABLE = new Set([429, 503]);

export interface SynthOptions {
  /** Extra tries per provider after a busy answer (default 3). */
  readonly retries?: number;
  /** Waits; replaced in tests. */
  readonly sleep?: (ms: number) => Promise<void>;
}

/** How long to wait before try `attempt` (1-based): the server's Retry-After, else 20 s, 40 s, 60 s. */
export function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const s =
    retryAfter !== null && /^\d{1,3}$/.test(retryAfter.trim()) ? Number(retryAfter) : 20 * attempt;
  return Math.min(65, Math.max(1, s)) * 1000;
}

/**
 * Tries each configured provider in order and returns the first audio. A busy answer (429,
 * 503) is retried after a pause, because free voice tiers allow only a few requests a minute.
 * Failure messages carry only the provider and HTTP status, never keys or response bodies.
 */
export async function synthesize(
  text: string,
  lang: SpeechLang,
  providers: readonly TtsProvider[],
  fetchFn: typeof fetch,
  opts: SynthOptions = {},
): Promise<SynthResult> {
  const retries = opts.retries ?? 3;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const failures: string[] = [];
  let configured = 0;
  for (const p of providers) {
    const req = p.request(text, lang);
    if (!req) continue;
    configured++;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetchFn(req.url, req.init);
        if (res.ok) return { kind: "ok", provider: p.id, audio: await p.decode(res), failures };
        if (RETRYABLE.has(res.status) && attempt < retries) {
          await sleep(retryDelayMs(attempt + 1, res.headers.get("retry-after")));
          continue;
        }
        failures.push(`${p.id}: HTTP ${res.status}`);
      } catch (e) {
        failures.push(`${p.id}: ${e instanceof Error ? e.name : "error"}`);
      }
      break;
    }
  }
  return configured === 0 ? { kind: "none-configured" } : { kind: "all-failed", failures };
}
