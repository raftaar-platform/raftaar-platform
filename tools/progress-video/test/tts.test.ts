import { describe, expect, it } from "vitest";
import {
  azureProvider,
  elevenLabsProvider,
  geminiProvider,
  pcmToWav,
  providersFromEnv,
  synthesize,
} from "../src/tts";

const fakeEnv = {
  AZURE_SPEECH_KEY: "test-azure-key",
  AZURE_SPEECH_REGION: "centralindia",
  GEMINI_API_KEY: "test-gemini-key",
  ELEVENLABS_API_KEY: "test-eleven-key",
  ELEVENLABS_VOICE_ID: "voice1234567",
};

const audioResponse = () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });
const geminiResponse = () =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { data: Buffer.from([0, 0, 1, 0]).toString("base64") } }],
          },
        },
      ],
    }),
    { status: 200 },
  );

describe("providers", () => {
  it("are skipped when their key is missing", () => {
    expect(azureProvider({}).request("سلام")).toBeNull();
    expect(geminiProvider({}).request("سلام")).toBeNull();
    expect(elevenLabsProvider({ ELEVENLABS_API_KEY: "k" }).request("سلام")).toBeNull();
  });

  it("send keys in headers, never in the URL", () => {
    for (const p of providersFromEnv(fakeEnv)) {
      const req = p.request("سلام");
      expect(req).not.toBeNull();
      if (!req) continue;
      expect(req.url).not.toContain("test-");
      expect(JSON.stringify(req.init.headers)).toContain("test-");
    }
  });

  it("follow TTS_ORDER and ignore unknown names", () => {
    expect(providersFromEnv({ TTS_ORDER: "gemini, nope, azure, gemini" }).map((p) => p.id)).toEqual(
      ["gemini", "azure"],
    );
    expect(providersFromEnv({}).map((p) => p.id)).toEqual(["azure", "gemini", "elevenlabs"]);
  });

  it("refuse a model name that could change the URL", () => {
    expect(() =>
      geminiProvider({ GEMINI_API_KEY: "k", GEMINI_TTS_MODEL: "x/../y" }).request("a"),
    ).toThrow();
  });
});

describe("synthesize", () => {
  it("uses the first provider that works", async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string) => {
      calls.push(new URL(url).host);
      return audioResponse();
    }) as unknown as typeof fetch;
    const r = await synthesize("سلام", providersFromEnv(fakeEnv), fetchFn);
    expect(r.kind === "ok" && r.provider).toBe("azure");
    expect(calls).toHaveLength(1);
  });

  it("falls back to the next provider when one fails", async () => {
    const fetchFn = (async (url: string) =>
      url.includes("microsoft")
        ? new Response("", { status: 401 })
        : geminiResponse()) as unknown as typeof fetch;
    const r = await synthesize("سلام", providersFromEnv(fakeEnv), fetchFn);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.provider).toBe("gemini");
    expect(r.audio.ext).toBe("wav");
    expect(r.failures).toEqual(["azure: HTTP 401"]);
  });

  it("survives a network error", async () => {
    const fetchFn = (async (url: string) => {
      if (url.includes("microsoft")) throw new TypeError("offline");
      return audioResponse();
    }) as unknown as typeof fetch;
    const r = await synthesize(
      "سلام",
      providersFromEnv({ ...fakeEnv, GEMINI_API_KEY: "" }),
      fetchFn,
    );
    expect(r.kind === "ok" && r.provider).toBe("elevenlabs");
  });

  it("reports when nothing is configured or everything fails", async () => {
    const fail = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect((await synthesize("a", providersFromEnv({}), fail)).kind).toBe("none-configured");
    const r = await synthesize("a", providersFromEnv(fakeEnv), fail);
    expect(r).toEqual({
      kind: "all-failed",
      failures: ["azure: HTTP 500", "gemini: HTTP 500", "elevenlabs: HTTP 500"],
    });
  });
});

describe("pcmToWav", () => {
  it("writes a valid 44-byte header", () => {
    const wav = Buffer.from(pcmToWav(new Uint8Array(480), 24_000));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.readUInt32LE(24)).toBe(24_000);
    expect(wav.readUInt32LE(40)).toBe(480);
    expect(wav.length).toBe(524);
  });
});
