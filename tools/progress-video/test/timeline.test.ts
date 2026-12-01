import { describe, expect, it } from "vitest";
import {
  SCENES,
  segmentsFor,
  timeline,
  VOICE_LEAD,
  VOICE_TAIL,
  type VoiceSegment,
} from "../src/timeline";

const seg = (scene: VoiceSegment["scene"], index: number, frames: number): VoiceSegment => ({
  scene,
  index,
  text: "x",
  file: `voice/${scene}-${index}.mp3`,
  frames,
});

describe("timeline", () => {
  it("uses the minimum lengths when there is no voice", () => {
    const t = timeline(3);
    expect(t.beats).toEqual([SCENES.beat, SCENES.beat, SCENES.beat]);
    expect(t.total).toBe(
      SCENES.hook + SCENES.headline + 3 * SCENES.beat + SCENES.proof + SCENES.outro,
    );
  });

  it("stretches each scene to its own clip so text and voice match", () => {
    const t = timeline(2, [seg("hook", 0, 90), seg("beat", 1, 100), seg("cta", 0, 30)]);
    expect(t.hook).toBe(VOICE_LEAD + 90 + VOICE_TAIL);
    expect(t.headline).toBe(SCENES.headline);
    expect(t.beats).toEqual([SCENES.beat, VOICE_LEAD + 100 + VOICE_TAIL]);
    expect(t.outro).toBe(SCENES.outro);
  });

  it("ignores segments without a file and clamps the highlight count", () => {
    const t = timeline(9, [{ scene: "beat", index: 0, text: "x", file: null, frames: 500 }]);
    expect(t.beats).toHaveLength(4);
    expect(t.beats[0]).toBe(SCENES.beat);
  });
});

describe("segmentsFor", () => {
  it("narrates scenes in screen order and skips a headline that repeats the hook", () => {
    const s = segmentsFor({
      hook: "Hook?",
      headline: "Hook?",
      highlights: ["A", " ", "B"],
      cta: "Follow",
    });
    expect(s.map((x) => `${x.scene}${x.index}`)).toEqual(["hook0", "beat0", "beat2", "cta0"]);
  });
});
