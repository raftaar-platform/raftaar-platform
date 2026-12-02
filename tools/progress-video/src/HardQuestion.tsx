import type { ReactNode } from "react";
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
import { BRAND, CONTACT, FONT_EN, FONT_UR } from "./brand";
import { SHORT_LABELS, type ShortLang, type ShortProps, shortTiming } from "./shorts";
import { VOICE_LEAD } from "./timeline";

/*
 * "Hard question" short (marketing, Dec 2026). Vertical 1080x1920, about 50 to 60 s.
 * Big captions carry every line, so it works with the sound off (most people start muted).
 * Content stays clear of the bottom 280 px, where Reels, TikTok and Shorts draw buttons.
 */

const { indigo, indigoNight, indigoBright, red, orange, amber, paper, mist } = BRAND;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const L = {
  en: { dir: "ltr" as const, font: FONT_EN, k: 1, line: 1.12 },
  ur: { dir: "rtl" as const, font: FONT_UR, k: 0.8, line: 1.9 },
};

function useIn(delay: number, damping = 18, stiffness = 140) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness } });
}

function Rise({ delay, children }: { delay: number; children: ReactNode }) {
  const p = useIn(delay);
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 40}px)` }}>{children}</div>;
}

function Text({
  lang,
  size,
  color = paper,
  weight = 800,
  children,
}: {
  lang: ShortLang;
  size: number;
  color?: string;
  weight?: number;
  children: ReactNode;
}) {
  const s = L[lang];
  return (
    <div
      dir={s.dir}
      style={{
        fontFamily: s.font,
        fontWeight: weight,
        fontSize: Math.round(size * s.k),
        lineHeight: s.line,
        letterSpacing: lang === "en" ? -1 : 0,
        color,
      }}
    >
      {children}
    </div>
  );
}

function Frame({
  lang,
  number,
  children,
  bg,
}: {
  lang: ShortLang;
  number: number;
  children: ReactNode;
  bg: string;
}) {
  const t = SHORT_LABELS[lang];
  return (
    <AbsoluteFill style={{ background: bg }}>
      <div
        dir={L[lang].dir}
        style={{
          position: "absolute",
          top: 90,
          left: 80,
          right: 80,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Img src={staticFile("brand/logo-dark.png")} style={{ width: 300 }} />
        <span
          style={{
            fontFamily: L[lang].font,
            fontWeight: 800,
            fontSize: Math.round(34 * L[lang].k),
            lineHeight: lang === "ur" ? 1.7 : 1,
            color: indigoNight,
            background: amber,
            padding: "10px 24px",
            borderRadius: 999,
          }}
        >
          {t.series(number)}
        </span>
      </div>
      <AbsoluteFill
        style={{ padding: "330px 80px 300px", justifyContent: "center" }}
        dir={L[lang].dir}
      >
        {children}
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          bottom: 300,
          [lang === "ur" ? "left" : "right"]: 80,
          fontFamily: L[lang].font,
          fontSize: Math.round(26 * L[lang].k),
          lineHeight: lang === "ur" ? 1.7 : 1,
          color: "rgba(255,255,255,0.6)",
        }}
      >
        {t.ai}
      </div>
    </AbsoluteFill>
  );
}

function Tag({ lang, color, children }: { lang: ShortLang; color: string; children: ReactNode }) {
  return (
    <span
      style={{
        display: "block",
        width: "fit-content",
        fontFamily: L[lang].font,
        fontWeight: 800,
        fontSize: Math.round(38 * L[lang].k),
        lineHeight: lang === "ur" ? 1.7 : 1,
        color: paper,
        background: color,
        padding: "10px 26px",
        borderRadius: 14,
        marginBottom: 36,
      }}
    >
      {children}
    </span>
  );
}

function Question({ p }: { p: ShortProps }) {
  const frame = useCurrentFrame();
  const punch = interpolate(frame, [0, 10], [1.08, 1], clamp);
  return (
    <Frame
      lang={p.lang}
      number={p.number}
      bg={`radial-gradient(1200px 900px at 80% 20%, ${indigoBright}, ${indigoNight} 70%)`}
    >
      <div style={{ transform: `scale(${punch})` }}>
        <Tag lang={p.lang} color={red}>
          {SHORT_LABELS[p.lang].asks}
        </Tag>
        <Text lang={p.lang} size={104}>
          {p.script.question}
        </Text>
      </div>
    </Frame>
  );
}

function Pain({ p }: { p: ShortProps }) {
  return (
    <Frame lang={p.lang} number={p.number} bg={indigoNight}>
      <Rise delay={4}>
        <div style={{ borderInlineStart: `14px solid ${red}`, paddingInlineStart: 40 }}>
          <Text lang={p.lang} size={74} color={mist} weight={600}>
            {p.script.pain}
          </Text>
        </div>
      </Rise>
    </Frame>
  );
}

function Step({ p, i }: { p: ShortProps; i: number }) {
  const n = p.script.steps.length;
  const ring = useIn(2, 12, 200);
  return (
    <Frame
      lang={p.lang}
      number={p.number}
      bg={`linear-gradient(170deg, ${indigo}, ${indigoNight})`}
    >
      <Tag lang={p.lang} color={indigoBright}>
        {SHORT_LABELS[p.lang].answer} · {i + 1}/{n}
      </Tag>
      <div style={{ display: "flex", gap: 40, alignItems: "flex-start" }}>
        <div
          style={{
            flex: "0 0 auto",
            width: 130,
            height: 130,
            borderRadius: 65,
            background: `linear-gradient(135deg, ${red}, ${orange})`,
            color: paper,
            fontFamily: FONT_EN,
            fontWeight: 800,
            fontSize: 72,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${ring})`,
          }}
        >
          {i + 1}
        </div>
        <Rise delay={6}>
          <Text lang={p.lang} size={78}>
            {p.script.steps[i]}
          </Text>
        </Rise>
      </div>
    </Frame>
  );
}

function Proof({ p }: { p: ShortProps }) {
  const card = useIn(4, 14, 160);
  return (
    <Frame lang={p.lang} number={p.number} bg={indigoNight}>
      <Tag lang={p.lang} color={orange}>
        {SHORT_LABELS[p.lang].rule}
      </Tag>
      <div
        style={{
          background: paper,
          borderRadius: 40,
          padding: "56px 56px 60px",
          transform: `scale(${0.9 + card * 0.1})`,
          opacity: card,
          boxShadow: "0 30px 80px rgba(0,0,0,0.35)",
        }}
      >
        <Text lang={p.lang} size={52} color={indigo} weight={600}>
          {p.script.proof.title}
        </Text>
        <div style={{ margin: "22px 0" }}>
          <Text lang={p.lang} size={92} color={red}>
            {p.script.proof.value}
          </Text>
        </div>
        <Text lang={p.lang} size={44} color={indigoNight} weight={600}>
          {p.script.proof.note}
        </Text>
      </div>
    </Frame>
  );
}

function Cta({ p }: { p: ShortProps }) {
  return (
    <Frame
      lang={p.lang}
      number={p.number}
      bg={`radial-gradient(1100px 900px at 20% 80%, ${indigoBright}, ${indigoNight} 70%)`}
    >
      <Rise delay={2}>
        <Text lang={p.lang} size={88}>
          {p.script.cta}
        </Text>
      </Rise>
      <Rise delay={12}>
        <div
          style={{
            marginTop: 60,
            background: paper,
            borderRadius: 32,
            padding: "36px 44px",
            fontFamily: FONT_EN,
            fontWeight: 800,
            color: indigo,
            direction: "ltr",
          }}
        >
          <div style={{ fontSize: 62 }}>{CONTACT.phoneDisplay}</div>
          <div style={{ fontSize: 48, color: red, marginTop: 12 }}>{CONTACT.website}</div>
        </div>
      </Rise>
    </Frame>
  );
}

export function HardQuestion(p: ShortProps) {
  const { durationInFrames } = useVideoConfig();
  const voiced = p.segments.filter((s) => s.file && s.frames > 0);
  const timing = shortTiming(p.script, voiced);
  const bed = voiced.length ? 0.16 : 0.7;
  let at = 0;
  return (
    <AbsoluteFill style={{ background: indigoNight }}>
      <Audio
        src={staticFile(p.musicFile)}
        loop
        volume={(f) =>
          interpolate(
            f,
            [0, 10, durationInFrames - 40, durationInFrames - 1],
            [0, bed, bed, 0],
            clamp,
          )
        }
      />
      {timing.scenes.map((s) => {
        const from = at;
        at += s.frames;
        const v = voiced.find((x) => x.scene === s.scene && x.index === s.index);
        return (
          <Sequence key={`${s.scene}-${s.index}`} from={from} durationInFrames={s.frames}>
            {s.scene === "question" ? <Question p={p} /> : null}
            {s.scene === "pain" ? <Pain p={p} /> : null}
            {s.scene === "step" ? <Step p={p} i={s.index} /> : null}
            {s.scene === "proof" ? <Proof p={p} /> : null}
            {s.scene === "cta" ? <Cta p={p} /> : null}
            {v?.file ? (
              <Sequence from={VOICE_LEAD}>
                <Audio src={staticFile(v.file)} volume={1} />
              </Sequence>
            ) : null}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
