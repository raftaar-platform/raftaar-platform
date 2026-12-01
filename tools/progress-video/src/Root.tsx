import { getAudioDurationInSeconds } from "@remotion/media-utils";
import { Composition, staticFile } from "remotion";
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

export function Root() {
  return (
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
                    frames: Math.ceil((await getAudioDurationInSeconds(staticFile(s.file))) * FPS),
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
  );
}
