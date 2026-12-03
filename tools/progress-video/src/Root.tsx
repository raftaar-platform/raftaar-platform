import { getAudioDurationInSeconds } from "@remotion/media-utils";
import { Composition, staticFile } from "remotion";
import { HardQuestion } from "./HardQuestion";
import { Promo } from "./Promo";
import { type PromoProps, promoTiming } from "./promo";
import { type ShortProps, shortSegments, shortTiming } from "./shorts";
import { baseDuration, FPS, ProgressUpdate, VOICE_START } from "./ProgressUpdate";
import { timeline } from "./timeline";
import type { ProgressProps } from "./props";

const sample: ProgressProps = {
  updateNumber: 1,
  taskId: "T-022",
  headline: "Money core: every rupee tracked",
  highlights: [
    "Cash on delivery recorded the moment a parcel is delivered",
    "Riders deposit cash at the hub with a receipt",
    "Seller payouts need two finance approvals",
  ],
  testsPassed: 120,
  dateLabel: "29 Nov 2026",
  musicFile: "music/the-final-mile.mp3",
  musicStartSeconds: 0,
  hook: "Where does your COD cash go?",
  cta: "Follow for update #2",
  voiceoverText: "",
  voiceoverFile: null,
  voiceSegments: [],
  tasksDone: 12,
  tasksTotal: 117,
  lang: "en",
};

const sampleScript: ShortProps["script"] = {
  question: "Can I book 100 parcels at once?",
  pain: "Typing every order by hand takes the whole evening.",
  steps: ["Upload one spreadsheet", "Every row is checked first", "Book all correct rows together"],
  proof: {
    title: "Parcels per file",
    value: "up to 200",
    note: "Same file twice? Nothing is booked twice.",
  },
  cta: "Apply as a seller today",
};
const sampleShort: ShortProps = {
  lang: "en",
  number: 1,
  slug: "sample",
  musicFile: "music/the-final-mile.mp3",
  script: sampleScript,
  segments: shortSegments(sampleScript),
};

const samplePromo: PromoProps = {
  slug: "sample",
  title: "Sample promo",
  musicFile: "music/raftaar-theme.mp3",
  musicVolume: 0.3,
  badge: "",
  beats: [
    {
      kind: "title",
      small: "EK NORMAL COURIER",
      big: "SIRF PARCEL UTHATA HAI",
      accent: "PARCEL",
      file: null,
      voiceFrames: 0,
    },
    {
      kind: "screen",
      small: "SELLER KE LIYE",
      big: "DASHBOARD",
      screen: "seller",
      file: null,
      voiceFrames: 0,
    },
    { kind: "end", big: "FOLLOW THE JOURNEY", accent: "FOLLOW", file: null, voiceFrames: 0 },
  ],
};

export function Root() {
  return (
    <>
      <Composition
        id="Promo"
        component={Promo}
        durationInFrames={promoTiming(samplePromo.beats).total}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={samplePromo}
        calculateMetadata={async ({ props }) => {
          // Measure each voice clip; a beat lasts as long as its own line (or its minimum).
          const beats = await Promise.all(
            props.beats.map(async (b) =>
              b.file
                ? {
                    ...b,
                    voiceFrames: Math.ceil(
                      (await getAudioDurationInSeconds(staticFile(b.file))) * FPS,
                    ),
                  }
                : b,
            ),
          );
          return { durationInFrames: promoTiming(beats).total, props: { ...props, beats } };
        }}
      />
      <Composition
        id="HardQuestion"
        component={HardQuestion}
        durationInFrames={shortTiming(sampleShort.script).total}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={sampleShort}
        calculateMetadata={async ({ props }) => {
          // Measure every narration clip; each scene then lasts as long as its own line.
          const measured = await Promise.all(
            props.segments.map(async (s) =>
              s.file
                ? {
                    ...s,
                    frames: Math.ceil((await getAudioDurationInSeconds(staticFile(s.file))) * FPS),
                  }
                : s,
            ),
          );
          return {
            durationInFrames: shortTiming(props.script, measured).total,
            props: { ...props, segments: measured },
          };
        }}
      />
      <Composition
        id="ProgressUpdate"
        component={ProgressUpdate}
        durationInFrames={baseDuration(sample.highlights.length)}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={sample}
        calculateMetadata={async ({ props }) => {
          const base = baseDuration(props.highlights.length);
          // Per-scene narration: measure every clip, then time each scene to its own clip.
          const segs = props.voiceSegments ?? [];
          if (segs.some((s) => s.file)) {
            const measured = await Promise.all(
              segs.map(async (s) =>
                s.file
                  ? {
                      ...s,
                      frames: Math.ceil(
                        (await getAudioDurationInSeconds(staticFile(s.file))) * FPS,
                      ),
                    }
                  : s,
              ),
            );
            const count = Math.min(4, Math.max(1, props.highlights.length));
            return {
              durationInFrames: timeline(count, measured).total,
              props: { ...props, voiceSegments: measured },
            };
          }
          if (!props.voiceoverFile) return { durationInFrames: base };
          const seconds = await getAudioDurationInSeconds(staticFile(props.voiceoverFile));
          return { durationInFrames: Math.max(base, VOICE_START + Math.ceil(seconds * FPS) + FPS) };
        }}
      />
    </>
  );
}
