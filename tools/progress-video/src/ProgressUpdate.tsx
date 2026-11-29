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
            top: 260 + i * 70,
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

function Intro({ updateNumber, dateLabel }: Pick<ProgressProps, "updateNumber" | "dateLabel">) {
  return (
    <AbsoluteFill style={{ background: INDIGO, color: PAPER, fontFamily: FONT, padding: 90 }}>
      <SpeedLines />
      <div style={{ marginTop: 760 }}>
        <FadeUp delay={4}>
          <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: -2 }}>
            Raftaar <span style={{ color: RED }}>Express</span>
          </div>
        </FadeUp>
        <FadeUp delay={14}>
          <div style={{ fontSize: 52, marginTop: 24, color: AMBER, fontWeight: 600 }}>
            Build update #{updateNumber}
          </div>
        </FadeUp>
        <FadeUp delay={22}>
          <div style={{ fontSize: 40, marginTop: 16, opacity: 0.8 }}>{dateLabel}</div>
        </FadeUp>
      </div>
    </AbsoluteFill>
  );
}

function Feature({
  taskId,
  headline,
  highlights,
}: Pick<ProgressProps, "taskId" | "headline" | "highlights">) {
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
            marginTop: 220,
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

function Outro() {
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
        <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.1 }}>Launching soon</div>
      </FadeUp>
      <FadeUp delay={10}>
        <div style={{ fontSize: 52, marginTop: 30 }}>raftaarexpress.pk</div>
      </FadeUp>
      <FadeUp delay={18}>
        <div style={{ fontSize: 40, marginTop: 30, opacity: 0.9 }}>Follow the build</div>
      </FadeUp>
    </AbsoluteFill>
  );
}

export const FPS = 30;
export const SCENES = { intro: 75, feature: 240, stats: 105, outro: 75 } as const;
export const DURATION = SCENES.intro + SCENES.feature + SCENES.stats + SCENES.outro;

export function ProgressUpdate(props: ProgressProps) {
  let at = 0;
  const seq = (len: number) => {
    const from = at;
    at += len;
    return { from, durationInFrames: len };
  };
  return (
    <AbsoluteFill>
      <Audio
        src={staticFile("music/the-final-mile.mp3")}
        startFrom={Math.round(props.musicStartSeconds * FPS)}
        volume={(f) =>
          interpolate(f, [0, 15, DURATION - 45, DURATION - 1], [0, 0.8, 0.8, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
      <Sequence {...seq(SCENES.intro)}>
        <Intro updateNumber={props.updateNumber} dateLabel={props.dateLabel} />
      </Sequence>
      <Sequence {...seq(SCENES.feature)}>
        <Feature taskId={props.taskId} headline={props.headline} highlights={props.highlights} />
      </Sequence>
      <Sequence {...seq(SCENES.stats)}>
        <Stats testsPassed={props.testsPassed} />
      </Sequence>
      <Sequence {...seq(SCENES.outro)}>
        <Outro />
      </Sequence>
    </AbsoluteFill>
  );
}
