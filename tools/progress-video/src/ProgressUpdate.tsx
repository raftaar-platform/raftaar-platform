import type { CSSProperties } from "react";
import {
  AbsoluteFill,
  Audio,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  staticFile,
  useVideoConfig,
} from "remotion";
import type { ProgressProps } from "./props";

// Brand tokens (TRD 3.13)
const INDIGO = "#25045F";
const RED = "#E40700";
const ORANGE = "#FA7B0A";
const AMBER = "#FE9915";
const PAPER = "#FFFFFF";
const FONT = "Inter, 'Segoe UI', Arial, sans-serif";

function FadeUp({
  delay,
  children,
  style,
}: {
  delay: number;
  children: React.ReactNode;
  style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200 } });
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 40}px)`, ...style }}>
      {children}
    </div>
  );
}

function SpeedLines() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            top: 1380 + i * 70,
            left: interpolate((frame * (14 + i * 4)) % 1600, [0, 1600], [-600, 1200]),
            width: 420 - i * 60,
            height: 10,
            borderRadius: 10,
            background: i % 2 ? AMBER : ORANGE,
            opacity: 0.85,
          }}
        />
      ))}
    </AbsoluteFill>
  );
}

function Hook({
  hook,
  updateNumber,
  dateLabel,
}: Pick<ProgressProps, "hook" | "updateNumber" | "dateLabel">) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Text is on screen from frame 0: people decide in the first second whether to stay.
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 180 } });
  const scale = interpolate(pop, [0, 1], [0.92, 1]);
  const underline = interpolate(frame, [6, 26], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ background: INDIGO, color: PAPER, fontFamily: FONT, padding: 90 }}>
      <SpeedLines />
      <div style={{ marginTop: 200, fontSize: 40, fontWeight: 700, color: AMBER }}>
        Raftaar <span style={{ color: RED }}>Express</span> · Build update #{updateNumber}
      </div>
      <div style={{ marginTop: 420, transform: `scale(${scale})`, transformOrigin: "left center" }}>
        <div style={{ fontSize: 104, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2 }}>
          {hook}
        </div>
        <div
          style={{
            height: 16,
            width: `${underline}%`,
            background: RED,
            borderRadius: 8,
            marginTop: 36,
          }}
        />
      </div>
      <div style={{ position: "absolute", bottom: 160, left: 90, fontSize: 36, opacity: 0.7 }}>
        {dateLabel}
      </div>
    </AbsoluteFill>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const frame = useCurrentFrame();
  if (total <= 0) return null;
  const pct = Math.min(100, (done / total) * 100);
  const w = interpolate(frame, [40, 90], [0, pct], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div style={{ position: "absolute", left: 90, right: 90, bottom: 220 }}>
      <div style={{ fontSize: 40, fontWeight: 700, marginBottom: 20 }}>
        Platform progress: {done} of {total} tasks
      </div>
      <div style={{ height: 34, borderRadius: 17, background: "#E4E0F0", overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            width: `${w}%`,
            background: `linear-gradient(90deg, ${ORANGE}, ${RED})`,
            borderRadius: 17,
          }}
        />
      </div>
    </div>
  );
}

function Feature({
  taskId,
  headline,
  highlights,
  tasksDone,
  tasksTotal,
}: Pick<ProgressProps, "taskId" | "headline" | "highlights" | "tasksDone" | "tasksTotal">) {
  return (
    <AbsoluteFill style={{ background: "#F7F6FB", color: INDIGO, fontFamily: FONT, padding: 90 }}>
      <FadeUp delay={0}>
        <div
          style={{
            display: "inline-block",
            background: ORANGE,
            color: PAPER,
            fontSize: 40,
            fontWeight: 700,
            padding: "10px 28px",
            borderRadius: 999,
            marginTop: 180,
          }}
        >
          {taskId}
        </div>
      </FadeUp>
      <FadeUp delay={8}>
        <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1.1, marginTop: 40 }}>
          {headline}
        </div>
      </FadeUp>
      <div style={{ marginTop: 70 }}>
        {highlights.map((h, i) => (
          <FadeUp key={h} delay={24 + i * 14}>
            <div style={{ display: "flex", gap: 28, alignItems: "flex-start", marginBottom: 40 }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  background: RED,
                  marginTop: 18,
                  flexShrink: 0,
                }}
              />
              <div style={{ fontSize: 48, lineHeight: 1.3 }}>{h}</div>
            </div>
          </FadeUp>
        ))}
      </div>
      <ProgressBar done={tasksDone} total={tasksTotal} />
    </AbsoluteFill>
  );
}

function Stats({ testsPassed }: Pick<ProgressProps, "testsPassed">) {
  const frame = useCurrentFrame();
  const shown = Math.round(
    interpolate(frame, [0, 30], [0, testsPassed], { extrapolateRight: "clamp" }),
  );
  return (
    <AbsoluteFill
      style={{
        background: INDIGO,
        color: PAPER,
        fontFamily: FONT,
        padding: 90,
        justifyContent: "center",
      }}
    >
      <FadeUp delay={0}>
        <div style={{ fontSize: 220, fontWeight: 800, color: AMBER, lineHeight: 1 }}>{shown}</div>
        <div style={{ fontSize: 56, marginTop: 20 }}>automated checks passing</div>
      </FadeUp>
      <FadeUp delay={30}>
        <div style={{ fontSize: 44, marginTop: 80, opacity: 0.85 }}>
          Built in Pakistan for Pakistan and beyond.
        </div>
      </FadeUp>
    </AbsoluteFill>
  );
}

function CallToAction({ cta }: Pick<ProgressProps, "cta">) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulse = 1 + 0.04 * Math.sin((frame / fps) * Math.PI * 2);
  return (
    <AbsoluteFill
      style={{
        background: RED,
        color: PAPER,
        fontFamily: FONT,
        padding: 90,
        justifyContent: "center",
      }}
    >
      <FadeUp delay={0}>
        <div style={{ fontSize: 44, fontWeight: 600, opacity: 0.9 }}>Building in public</div>
      </FadeUp>
      <FadeUp delay={6}>
        <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1.08, marginTop: 24 }}>{cta}</div>
      </FadeUp>
      <FadeUp delay={16}>
        <div
          style={{
            display: "inline-block",
            marginTop: 60,
            background: PAPER,
            color: RED,
            fontSize: 52,
            fontWeight: 800,
            padding: "22px 48px",
            borderRadius: 999,
            transform: `scale(${pulse})`,
            transformOrigin: "left center",
          }}
        >
          Follow Raftaar Express
        </div>
      </FadeUp>
      <FadeUp delay={26}>
        <div style={{ fontSize: 44, marginTop: 70 }}>
          Which city should we reach next? Comment below
        </div>
      </FadeUp>
      <FadeUp delay={34}>
        <div style={{ fontSize: 40, marginTop: 40, opacity: 0.9 }}>raftaarexpress.pk</div>
      </FadeUp>
    </AbsoluteFill>
  );
}

export const FPS = 30;
/** 16 s base cut: hook 2 s, feature 7.5 s, stats 2.5 s, call to action 4 s. */
export const SCENES = { hook: 60, feature: 225, stats: 75, cta: 120 } as const;
export const DURATION = SCENES.hook + SCENES.feature + SCENES.stats + SCENES.cta;
/** Narration starts after the hook lands and must finish before the last second. */
export const VOICE_START = 12;

/** Longer narration stretches the feature scene; the video is never cut short. */
export function durationFor(voiceSeconds: number): number {
  const needed = VOICE_START + Math.ceil(voiceSeconds * FPS) + FPS;
  return Math.max(DURATION, needed);
}

export function ProgressUpdate(props: ProgressProps) {
  const { durationInFrames } = useVideoConfig();
  const feature = SCENES.feature + (durationInFrames - DURATION);
  const hasVoice = Boolean(props.voiceoverFile);
  // Music sits under the voice; without a voice it carries the video.
  const bed = hasVoice ? 0.22 : 0.8;
  let at = 0;
  const seq = (len: number) => {
    const from = at;
    at += len;
    return { from, durationInFrames: len };
  };
  return (
    <AbsoluteFill>
      <Audio
        src={staticFile(props.musicFile)}
        loop
        startFrom={Math.round(props.musicStartSeconds * FPS)}
        volume={(f) =>
          interpolate(
            f,
            [0, 10, VOICE_START, durationInFrames - 45, durationInFrames - 1],
            [0, 0.8, bed, bed, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          )
        }
      />
      {props.voiceoverFile ? (
        <Sequence from={VOICE_START}>
          <Audio src={staticFile(props.voiceoverFile)} volume={1} />
        </Sequence>
      ) : null}
      <Sequence {...seq(SCENES.hook)}>
        <Hook hook={props.hook} updateNumber={props.updateNumber} dateLabel={props.dateLabel} />
      </Sequence>
      <Sequence {...seq(feature)}>
        <Feature
          taskId={props.taskId}
          headline={props.headline}
          highlights={props.highlights}
          tasksDone={props.tasksDone}
          tasksTotal={props.tasksTotal}
        />
      </Sequence>
      <Sequence {...seq(SCENES.stats)}>
        <Stats testsPassed={props.testsPassed} />
      </Sequence>
      <Sequence {...seq(SCENES.cta)}>
        <CallToAction cta={props.cta} />
      </Sequence>
    </AbsoluteFill>
  );
}
