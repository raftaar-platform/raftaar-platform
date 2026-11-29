import { Composition } from "remotion";
import { DURATION, FPS, ProgressUpdate } from "./ProgressUpdate";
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
};

export function Root() {
  return (
    <Composition
      id="ProgressUpdate"
      component={ProgressUpdate}
      durationInFrames={DURATION}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={sample}
    />
  );
}
