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
    expect(azureProvider({}).request("سلام", "ur")).toBeNull();
    expect(geminiProvider({}).request("سلام", "ur")).toBeNull();
    expect(elevenLabsProvider({ ELEVENLABS_API_KEY: "k" }).request("سلام", "ur")).toBeNull();
  });

  it("send keys in headers, never in the URL", () => {
    for (const p of providersFromEnv(fakeEnv)) {
      const req = p.request("سلام", "ur");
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
      geminiProvider({ GEMINI_API_KEY: "k", GEMINI_TTS_MODEL: "x/../y" }).request("a", "ur"),
    ).toThrow();
  });
});

describe("languages", () => {
  it("uses Azure only for Urdu; Gemini and ElevenLabs speak both", () => {
    expect(azureProvider(fakeEnv).request("Hello", "en")).toBeNull();
    expect(azureProvider(fakeEnv).request("سلام", "ur")).not.toBeNull();
    const g = geminiProvider(fakeEnv).request("Hello", "en");
    expect(String(g?.init.body)).toContain("Pakistani English");
    const e = elevenLabsProvider(fakeEnv).request("Hello", "en");
    expect(JSON.parse(String(e?.init.body)).language_code).toBe("en");
  });

  it("an English video skips Azure and goes straight to Gemini", async () => {
    const hosts: string[] = [];
    const fetchFn = (async (url: string) => {
      hosts.push(new URL(url).host);
      return geminiResponse();
    }) as unknown as typeof fetch;
    const r = await synthesize("Hello", "en", providersFromEnv(fakeEnv), fetchFn);
    expect(r.kind === "ok" && r.provider).toBe("gemini");
    expect(hosts).toEqual(["generativelanguage.googleapis.com"]);
  });
});

describe("synthesize", () => {
  it("uses the first provider that works", async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string) => {
      calls.push(new URL(url).host);
      return audioResponse();
    }) as unknown as typeof fetch;
    const r = await synthesize("سلام", "ur", providersFromEnv(fakeEnv), fetchFn);
    expect(r.kind === "ok" && r.provider).toBe("azure");
    expect(calls).toHaveLength(1);
  });

  it("falls back to the next provider when one fails", async () => {
    const fetchFn = (async (url: string) =>
      url.includes("microsoft")
        ? new Response("", { status: 401 })
        : geminiResponse()) as unknown as typeof fetch;
    const r = await synthesize("سلام", "ur", providersFromEnv(fakeEnv), fetchFn);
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
      "ur",
      providersFromEnv({ ...fakeEnv, GEMINI_API_KEY: "" }),
      fetchFn,
    );
    expect(r.kind === "ok" && r.provider).toBe("elevenlabs");
  });

  it("reports when nothing is configured or everything fails", async () => {
    const fail = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect((await synthesize("a", "ur", providersFromEnv({}), fail)).kind).toBe("none-configured");
    const r = await synthesize("a", "ur", providersFromEnv(fakeEnv), fail);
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

describe("busy voice service", () => {
  it("waits and tries again after 429, then succeeds", async () => {
    const { synthesize: synth, providersFromEnv: pf, retryDelayMs } = await import("../src/tts");
    let calls = 0;
    const waits: number[] = [];
    const fetchFn = (async () => {
      calls++;
      return calls < 3
        ? new Response("", { status: 429, headers: calls === 1 ? { "retry-after": "7" } : {} })
        : new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ inlineData: { data: "AAAA" } }] } }],
            }),
            {
              status: 200,
            },
          );
    }) as unknown as typeof fetch;
    const r = await synth(
      "Hello",
      "en",
      pf({ GEMINI_API_KEY: "k", TTS_ORDER: "gemini" }),
      fetchFn,
      {
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );
    expect(r.kind).toBe("ok");
    expect(waits).toEqual([7000, 40000]);
    expect(retryDelayMs(5, null)).toBe(65000);
  });

  it("gives up after the retries and reports only the status", async () => {
    const { synthesize: synth, providersFromEnv: pf } = await import("../src/tts");
    const busy = (async () =>
      new Response("secret body", { status: 429 })) as unknown as typeof fetch;
    const r = await synth("Hello", "en", pf({ GEMINI_API_KEY: "k", TTS_ORDER: "gemini" }), busy, {
      retries: 2,
      sleep: async () => {},
    });
    expect(r).toEqual({ kind: "all-failed", failures: ["gemini: HTTP 429"] });
  });
});
