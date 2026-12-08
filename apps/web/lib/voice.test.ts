import { describe, expect, it } from "vitest";
import { pickVoice } from "./voice";

describe("voice prompts (T-067)", () => {
  const voices = [{ lang: "en-US" }, { lang: "ur-IN" }, { lang: "en-PK" }];
  it("prefers the Pakistani voice, then the same language", () => {
    expect(pickVoice(voices, "en")?.lang).toBe("en-PK");
    expect(pickVoice(voices, "ur")?.lang).toBe("ur-IN");
    expect(pickVoice([{ lang: "ur-PK" }, ...voices], "ur")?.lang).toBe("ur-PK");
  });
  it("returns none when no voice fits (browser default reads it)", () => {
    expect(pickVoice([{ lang: "fr-FR" }], "ur")).toBeNull();
  });
});
