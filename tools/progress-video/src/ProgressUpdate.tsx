import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BRAND, CONTACT, FONT_EN, FONT_UR, LABELS, SOCIAL, SOCIAL_ICON } from "./brand";
import type { Lang, ProgressProps } from "./props";

/*
 * Branded build update (T-096). Vertical 1080x1920, about 21 s:
 *   hook (pattern interrupt) -> headline -> one beat per highlight -> proof -> outro
 * The outro carries the logo, phone, email, website and social pages, and stays on
 * screen long enough to read. Content keeps clear of the bottom 260 px, where TikTok,
 * Reels and Shorts draw their own buttons.
 */

import { FPS, SCENES, timeline, VOICE_LEAD } from "./timeline";

export { FPS, SCENES };
/** Base cut with three highlights. */
export const DURATION =
  SCENES.hook + SCENES.headline + 3 * SCENES.beat + SCENES.proof + SCENES.outro;
/** Narration starts after the hook lands and must finish before the last second. */
export const VOICE_START = 12;

/** Longer narration stretches the video; it is never cut short. */
export function durationFor(voiceSeconds: number): number {
  const needed = VOICE_START + Math.ceil(voiceSeconds * FPS) + FPS;
  return Math.max(DURATION, needed);
}

/** Length for a given number of highlights (1 to 4), before any narration stretch. */
export function baseDuration(highlights: number): number {
  const beats = Math.min(4, Math.max(1, highlights));
  return SCENES.hook + SCENES.headline + beats * SCENES.beat + SCENES.proof + SCENES.outro;
}

const { indigo, indigoNight, indigoBright, red, redDark, orange, amber, paper, mist } = BRAND;

interface LangStyle {
  readonly dir: "ltr" | "rtl";
  readonly font: string;
  /** Nastaliq needs a smaller size and taller lines to read at the same weight. */
  readonly size: (px: number) => number;
  readonly line: number;
}

const STYLE: Record<Lang, LangStyle> = {
  en: { dir: "ltr", font: FONT_EN, size: (px) => px, line: 1.08 },
  ur: { dir: "rtl", font: FONT_UR, size: (px) => Math.round(px * 0.82), line: 1.85 },
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function useSpring(delay: number, damping = 16, stiffness = 170) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness } });
}

function Rise({
  delay,
  children,
  style,
}: {
  delay: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const p = useSpring(delay, 200, 120);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 50}px)`, ...style }}>
      {children}
    </div>
  );
}

/** Words slam in one after another, the last one in amber. */
function SlamWords({
  text,
  lang,
  size,
  color,
}: {
  text: string;
  lang: Lang;
  size: number;
  color: string;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const st = STYLE[lang];
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <div
      dir={st.dir}
      style={{
        fontFamily: st.font,
        fontWeight: 800,
        fontSize: st.size(size),
        lineHeight: st.line,
        letterSpacing: lang === "en" ? -2 : 0,
        color,
        display: "flex",
        flexWrap: "wrap",
        gap: `0 ${st.size(size) * 0.28}px`,
      }}
    >
      {words.map((w, i) => {
        const p = spring({
          frame: frame - 2 - i * 3,
          fps,
          config: { damping: 11, stiffness: 220 },
        });
        const last = i === words.length - 1;
        return (
          <span
            key={`${w}-${i}`}
            style={{
              display: "inline-block",
              opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
              transform: `scale(${interpolate(p, [0, 1], [1.9, 1])})`,
              color: last ? amber : color,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

function SpeedStreaks({ top = 0, opacity = 0.9 }: { top?: number; opacity?: number }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            top: top + i * 130,
            left: interpolate((frame * (22 + i * 5) + i * 330) % 2200, [0, 2200], [-900, 1400]),
            width: 520 - i * 50,
            height: 12 - (i % 3) * 3,
            borderRadius: 12,
            background: `linear-gradient(90deg, transparent, ${i % 2 ? amber : red})`,
            transform: "rotate(-14deg)",
          }}
        />
      ))}
    </AbsoluteFill>
  );
}

function Logo({
  width,
  light = true,
  delay = 0,
}: {
  width: number;
  light?: boolean;
  delay?: number;
}) {
  const p = useSpring(delay, 14, 160);
  return (
    <Img
      src={staticFile(light ? "brand/logo-dark.png" : "brand/logo-light.png")}
      style={{ width, opacity: p, transform: `translateY(${(1 - p) * -30}px)` }}
    />
  );
}

function Hook({ hook, updateNumber, lang }: { hook: string; updateNumber: number; lang: Lang }) {
  const frame = useCurrentFrame();
  const t = LABELS[lang];
  const st = STYLE[lang];
  const punch = interpolate(frame, [0, 8], [1.12, 1], clamp);
  // A short flash for the "pop", but the words are readable from the very first frame (thumbnail).
  const flash = interpolate(frame, [0, 3], [0.45, 0], clamp);
  const sticker = useSpring(10, 9, 200);
  const bar = interpolate(frame, [18, 40], [0, 100], clamp);
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1200px 900px at 80% 20%, ${indigoBright} 0%, ${indigoNight} 70%)`,
        overflow: "hidden",
      }}
    >
      <SpeedStreaks top={1180} />
      <AbsoluteFill style={{ transform: `scale(${punch})`, padding: 90 }}>
        <div style={{ marginTop: 120 }}>
          <Logo width={460} />
        </div>
        <div
          dir={st.dir}
          style={{
            alignSelf: lang === "ur" ? "flex-end" : "flex-start",
            marginTop: 300,
            display: "inline-flex",
            gap: 16,
            alignItems: "center",
            background: amber,
            color: indigoNight,
            fontFamily: st.font,
            fontWeight: 800,
            fontSize: st.size(40),
            lineHeight: lang === "ur" ? 1.6 : 1,
            padding: "14px 30px",
            borderRadius: 999,
            transform: `rotate(${lang === "ur" ? 3 : -3}deg) scale(${sticker})`,
          }}
        >
          <span style={{ background: red, color: paper, borderRadius: 999, padding: "4px 16px" }}>
            {t.newTag}
          </span>
          {t.update(updateNumber)}
        </div>
        <div style={{ marginTop: 70 }}>
          <SlamWords text={hook} lang={lang} size={lang === "ur" ? 130 : 116} color={paper} />
        </div>
        <div
          style={{
            height: 18,
            width: `${bar}%`,
            background: `linear-gradient(90deg, ${red}, ${orange})`,
            borderRadius: 9,
            marginTop: 40,
            alignSelf: lang === "ur" ? "flex-end" : "flex-start",
          }}
        />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: paper, opacity: flash }} />
    </AbsoluteFill>
  );
}

function Headline({ headline, taskId, lang }: { headline: string; taskId: string; lang: Lang }) {
  const frame = useCurrentFrame();
  const st = STYLE[lang];
  // Red panel wipes in diagonally, from the reading side.
  const wipe = interpolate(frame, [0, 12], [0, 140], clamp);
  const clip =
    lang === "ur"
      ? `polygon(${100 - wipe}% 0, 100% 0, 100% 100%, ${100 - wipe + 40}% 100%)`
      : `polygon(0 0, ${wipe}% 0, ${wipe - 40}% 100%, 0 100%)`;
  return (
    <AbsoluteFill style={{ background: indigoNight }}>
      <AbsoluteFill
        style={{ background: `linear-gradient(160deg, ${red}, ${redDark})`, clipPath: clip }}
      />
      <SpeedStreaks top={1300} opacity={0.35} />
      <AbsoluteFill style={{ padding: 90, justifyContent: "center" }} dir={st.dir}>
        <Rise delay={10}>
          <div
            style={{
              display: "inline-block",
              fontFamily: FONT_EN,
              fontWeight: 800,
              fontSize: 36,
              color: red,
              background: paper,
              padding: "10px 26px",
              borderRadius: 999,
            }}
          >
            {taskId}
          </div>
        </Rise>
        <Rise delay={14} style={{ marginTop: 40 }}>
          <div
            style={{
              fontFamily: st.font,
              fontWeight: 800,
              fontSize: st.size(96),
              lineHeight: st.line,
              letterSpacing: lang === "en" ? -1.5 : 0,
              color: paper,
              textShadow: "0 6px 30px rgba(0,0,0,0.25)",
            }}
          >
            {headline}
          </div>
        </Rise>
      </AbsoluteFill>
      <div style={{ position: "absolute", top: 110, [lang === "ur" ? "left" : "right"]: 90 }}>
        <Logo width={260} delay={6} />
      </div>
    </AbsoluteFill>
  );
}

function CheckMark({ delay }: { delay: number }) {
  const frame = useCurrentFrame();
  const draw = interpolate(frame, [delay, delay + 12], [60, 0], clamp);
  const ring = useSpring(delay - 4, 12, 200);
  return (
    <svg width={150} height={150} viewBox="0 0 100 100" style={{ transform: `scale(${ring})` }}>
      <circle cx={50} cy={50} r={46} fill={red} />
      <path
        d="M28 52 L44 67 L73 36"
        fill="none"
        stroke={paper}
        strokeWidth={10}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={60}
        strokeDashoffset={draw}
      />
    </svg>
  );
}

function Beat({
  text,
  index,
  count,
  lang,
  length,
}: {
  text: string;
  index: number;
  count: number;
  lang: Lang;
  length: number;
}) {
  const frame = useCurrentFrame();
  const st = STYLE[lang];
  // Whip in from the reading side, with a little skew for speed.
  const inP = useSpring(0, 18, 240);
  const from = lang === "ur" ? -1 : 1;
  const x = (1 - inP) * 1100 * from;
  const skew = (1 - inP) * -12 * from;
  const out = interpolate(frame, [length - 6, length], [0, -1100 * from], clamp);
  return (
    <AbsoluteFill style={{ background: mist, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          top: 200,
          [lang === "ur" ? "left" : "right"]: 60,
          fontFamily: FONT_EN,
          fontWeight: 800,
          fontSize: 420,
          lineHeight: 1,
          color: "transparent",
          WebkitTextStroke: `4px ${red}33`,
        }}
      >
        {String(index + 1).padStart(2, "0")}
      </div>
      <AbsoluteFill
        dir={st.dir}
        style={{
          padding: 90,
          justifyContent: "center",
          transform: `translateX(${x + out}px) skewX(${skew}deg)`,
        }}
      >
        <CheckMark delay={6} />
        <div
          style={{
            marginTop: 50,
            fontFamily: st.font,
            fontWeight: 800,
            fontSize: st.size(78),
            lineHeight: lang === "ur" ? st.line : 1.15,
            color: indigo,
          }}
        >
          {text}
        </div>
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          bottom: 300,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 18,
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            style={{
              width: i === index ? 64 : 18,
              height: 18,
              borderRadius: 9,
              background: i <= index ? red : "#D9D4EA",
            }}
          />
        ))}
      </div>
      <div style={{ position: "absolute", top: 110, [lang === "ur" ? "right" : "left"]: 90 }}>
        <Logo width={240} light={false} />
      </div>
    </AbsoluteFill>
  );
}

function Proof({
  testsPassed,
  tasksDone,
  tasksTotal,
  lang,
}: Pick<ProgressProps, "testsPassed" | "tasksDone" | "tasksTotal" | "lang">) {
  const frame = useCurrentFrame();
  const t = LABELS[lang];
  const st = STYLE[lang];
  const shown = Math.round(interpolate(frame, [0, 32], [0, testsPassed], clamp));
  const pct = tasksTotal > 0 ? Math.min(100, (tasksDone / tasksTotal) * 100) : 0;
  const w = interpolate(frame, [20, 60], [0, pct], clamp);
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${indigo}, ${indigoNight})`,
        padding: 90,
        justifyContent: "center",
        color: paper,
      }}
      dir={st.dir}
    >
      <Rise delay={0}>
        <div
          style={{
            fontFamily: FONT_EN,
            fontWeight: 800,
            fontSize: 260,
            lineHeight: 1,
            color: amber,
          }}
        >
          {shown}
        </div>
        <div
          style={{
            fontFamily: st.font,
            fontWeight: 700,
            fontSize: st.size(58),
            lineHeight: st.line,
          }}
        >
          {t.checks}
        </div>
      </Rise>
      {tasksTotal > 0 ? (
        <Rise delay={16} style={{ marginTop: 90 }}>
          <div
            style={{
              fontFamily: st.font,
              fontWeight: 700,
              fontSize: st.size(44),
              lineHeight: st.line,
            }}
          >
            {t.progress(tasksDone, tasksTotal)}
          </div>
          <div
            style={{
              marginTop: 24,
              height: 36,
              borderRadius: 18,
              background: "rgba(255,255,255,0.15)",
              overflow: "hidden",
              direction: st.dir,
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${w}%`,
                borderRadius: 18,
                background: `linear-gradient(90deg, ${orange}, ${red})`,
              }}
            />
          </div>
        </Rise>
      ) : null}
      <Rise delay={30} style={{ marginTop: 80 }}>
        <div
          style={{
            fontFamily: st.font,
            fontWeight: 700,
            fontSize: st.size(42),
            lineHeight: st.line,
            opacity: 0.85,
          }}
        >
          {t.built}
        </div>
      </Rise>
    </AbsoluteFill>
  );
}

/** Generic line icons (not any company's logo). */
function Icon({ kind }: { kind: "phone" | "mail" | "web" }) {
  const common = {
    fill: "none",
    stroke: paper,
    strokeWidth: 7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;
  return (
    <svg width={64} height={64} viewBox="0 0 100 100" style={{ flexShrink: 0 }}>
      <circle cx={50} cy={50} r={50} fill={red} />
      {kind === "phone" ? (
        <path
          {...common}
          d="M36 26 L44 26 L48 40 L41 45 Q46 57 55 60 L60 53 L74 57 L74 65 Q72 74 62 73 Q36 68 27 38 Q27 28 36 26 Z"
        />
      ) : kind === "mail" ? (
        <>
          <rect {...common} x={24} y={32} width={52} height={36} rx={5} />
          <path {...common} d="M26 35 L50 53 L74 35" />
        </>
      ) : (
        <>
          <circle {...common} cx={50} cy={50} r={24} />
          <path {...common} d="M26 50 H74 M50 26 Q36 50 50 74 M50 26 Q64 50 50 74" />
        </>
      )}
    </svg>
  );
}

function Outro({ cta, lang }: { cta: string; lang: Lang }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = LABELS[lang];
  const st = STYLE[lang];
  const logo = useSpring(0, 12, 140);
  const pulse = 1 + 0.035 * Math.sin((frame / fps) * Math.PI * 2);
  const rows: readonly (readonly ["phone" | "mail" | "web", string, string])[] = [
    ["phone", t.call, CONTACT.phoneDisplay],
    ["mail", t.email, CONTACT.email],
    ["web", t.web, CONTACT.website],
  ];
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1100px 800px at 50% 10%, ${indigoBright}, ${indigoNight} 75%)`,
        color: paper,
        padding: "120px 80px 280px",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <SpeedStreaks top={60} opacity={0.25} />
      <div style={{ transform: `scale(${interpolate(logo, [0, 1], [0.6, 1])})`, opacity: logo }}>
        <Img src={staticFile("brand/logo-dark.png")} style={{ width: 860 }} />
      </div>
      <Rise delay={8}>
        <div
          dir={st.dir}
          style={{
            fontFamily: st.font,
            fontWeight: 700,
            fontSize: st.size(50),
            lineHeight: st.line,
            textAlign: "center",
            color: amber,
            marginTop: 16,
          }}
        >
          {t.tagline}
        </div>
      </Rise>
      <Rise delay={14} style={{ marginTop: 44 }}>
        <div
          dir={st.dir}
          style={{
            fontFamily: st.font,
            fontWeight: 800,
            fontSize: st.size(56),
            lineHeight: lang === "ur" ? 1.7 : 1.1,
            textAlign: "center",
            background: red,
            padding: lang === "ur" ? "12px 48px 22px" : "26px 48px",
            borderRadius: 999,
            transform: `scale(${pulse})`,
            boxShadow: "0 18px 50px rgba(236,7,2,0.45)",
          }}
        >
          {cta}
        </div>
      </Rise>
      <Rise delay={22} style={{ marginTop: 56, width: "100%" }}>
        {/* Contact card: solid white with a brand accent so it reads clearly on phones. */}
        <div
          style={{
            background: paper,
            color: indigo,
            borderRadius: 36,
            overflow: "hidden",
            boxShadow: "0 30px 80px rgba(0,0,0,0.35)",
            borderTop: `12px solid ${red}`,
          }}
        >
          {rows.map(([kind, label, value], i) => (
            <div
              key={kind}
              dir={st.dir}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 28,
                padding: "28px 44px",
                borderTop: i === 0 ? "none" : "2px solid rgba(46,9,112,0.08)",
              }}
            >
              <Icon kind={kind} />
              <div>
                <div
                  style={{
                    fontFamily: st.font,
                    fontWeight: 700,
                    fontSize: lang === "ur" ? 34 : 30,
                    lineHeight: lang === "ur" ? 1.7 : 1.2,
                    color: "rgba(46,9,112,0.6)",
                  }}
                >
                  {label}
                </div>
                <div
                  dir="ltr"
                  style={{ fontFamily: FONT_EN, fontWeight: 800, fontSize: 48, lineHeight: 1.15 }}
                >
                  {value}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Rise>
      <Rise delay={32} style={{ marginTop: 44, width: "100%" }}>
        <div
          dir={st.dir}
          style={{
            fontFamily: st.font,
            fontWeight: 700,
            fontSize: lang === "ur" ? 40 : 38,
            lineHeight: lang === "ur" ? 1.7 : 1.2,
            textAlign: "center",
            opacity: 0.9,
          }}
        >
          {t.follow}
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 18,
            marginTop: 26,
          }}
        >
          {SOCIAL.map((s, i) => {
            const icon = SOCIAL_ICON[s];
            return (
              <div
                key={s}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontFamily: FONT_EN,
                  fontWeight: 800,
                  fontSize: 40,
                  padding: "18px 34px",
                  borderRadius: 999,
                  background: paper,
                  color: indigo,
                  boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
                  opacity: interpolate(frame, [36 + i * 3, 44 + i * 3], [0, 1], clamp),
                  transform: `translateY(${interpolate(frame, [36 + i * 3, 46 + i * 3], [30, 0], clamp)}px)`,
                }}
              >
                {icon ? <Img src={staticFile(icon)} style={{ width: 52, height: 52 }} /> : null}
                {s}
              </div>
            );
          })}
        </div>
      </Rise>
    </AbsoluteFill>
  );
}

export function ProgressUpdate(props: ProgressProps) {
  const { durationInFrames } = useVideoConfig();
  const lang: Lang = props.lang === "ur" ? "ur" : "en";
  const highlights = props.highlights.length ? props.highlights.slice(0, 4) : [props.headline];
  const base = baseDuration(highlights.length);
  const voiced = (props.voiceSegments ?? []).filter((s) => s.file && s.frames > 0);
  // Per-scene narration: every scene lasts as long as its own line (T-104).
  const t = voiced.length ? timeline(highlights.length, voiced) : null;
  // Single-clip narration (PR's own Voiceover line): the extra time goes to the beats.
  const beat = SCENES.beat + Math.floor(Math.max(0, durationInFrames - base) / highlights.length);
  const beatLen = (i: number) => t?.beats[i] ?? beat;
  const voice = (scene: string, index = 0) => {
    const s = voiced.find((x) => x.scene === scene && x.index === index);
    return s?.file ? (
      <Sequence from={VOICE_LEAD}>
        <Audio src={staticFile(s.file)} volume={1} />
      </Sequence>
    ) : null;
  };
  const hasVoice = Boolean(props.voiceoverFile) || voiced.length > 0;
  const bed = hasVoice ? 0.22 : 0.85;
  let at = 0;
  const seq = (len: number) => {
    const from = at;
    at += len;
    return { from, durationInFrames: len };
  };
  return (
    <AbsoluteFill style={{ background: indigoNight }}>
      <Audio
        src={staticFile(props.musicFile)}
        loop
        startFrom={Math.round(props.musicStartSeconds * FPS)}
        volume={(f) =>
          interpolate(
            f,
            [0, 8, VOICE_START, durationInFrames - 45, durationInFrames - 1],
            [0, 0.9, bed, bed, 0],
            clamp,
          )
        }
      />
      {props.voiceoverFile ? (
        <Sequence from={VOICE_START}>
          <Audio src={staticFile(props.voiceoverFile)} volume={1} />
        </Sequence>
      ) : null}
      <Sequence {...seq(t?.hook ?? SCENES.hook)}>
        <Hook hook={props.hook} updateNumber={props.updateNumber} lang={lang} />
        {voice("hook")}
      </Sequence>
      <Sequence {...seq(t?.headline ?? SCENES.headline)}>
        <Headline headline={props.headline} taskId={props.taskId} lang={lang} />
        {voice("headline")}
      </Sequence>
      {highlights.map((h, i) => (
        <Sequence key={h} {...seq(beatLen(i))}>
          <Beat text={h} index={i} count={highlights.length} lang={lang} length={beatLen(i)} />
          {voice("beat", i)}
        </Sequence>
      ))}
      <Sequence {...seq(SCENES.proof)}>
        <Proof
          testsPassed={props.testsPassed}
          tasksDone={props.tasksDone}
          tasksTotal={props.tasksTotal}
          lang={lang}
        />
      </Sequence>
      <Sequence {...seq(Math.max(SCENES.outro, durationInFrames - at))}>
        <Outro cta={props.cta} lang={lang} />
        {voice("cta")}
      </Sequence>
    </AbsoluteFill>
  );
}
