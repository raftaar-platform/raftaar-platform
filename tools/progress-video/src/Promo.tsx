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
import { BRAND, FONT_EN, FONT_UR } from "./brand";
import { type PromoBeatTimed, type PromoProps, promoTiming } from "./promo";
import { VOICE_LEAD } from "./timeline";

/*
 * Promo films (Dec 2026), vertical 1080x1920. Dark cinematic look, captions that land word by
 * word, real Raftaar screens as floating cards. Original design: our colours, our mascot (a
 * parcel), our screens. Everything important stays above the bottom 280 px, where Reels,
 * TikTok and Shorts draw their buttons.
 */

const { indigoBright, red, orange, amber, paper, indigoNight, mist } = BRAND;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const URDU = /[؀-ۿ]/;
const MONO = "'DejaVu Sans Mono', 'Courier New', monospace";
const GREEN = "#4ADE80";

function useSpring(delay: number, damping = 16, stiffness = 150): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness } });
}

/* ---------- background ---------- */

const BOKEH = Array.from({ length: 14 }, (_, i) => ({
  x: (i * 337) % 1080,
  y: (i * 613) % 1920,
  r: 60 + ((i * 47) % 140),
  c: [indigoBright, red, orange, amber][i % 4],
  speed: 0.15 + (i % 5) * 0.06,
}));

function Backdrop({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const frame = useCurrentFrame();
  if (tone === "light") {
    return (
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 45%, #FFFFFF 0%, ${mist} 55%, #D9D4E6 100%)`,
        }}
      />
    );
  }
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at 50% 38%, #2A0E5C 0%, #12052B 45%, #06020F 100%)`,
        overflow: "hidden",
      }}
    >
      {BOKEH.map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: b.x - b.r,
            top:
              ((b.y - frame * b.speed * 3) % 2200) - b.r + (b.y < frame * b.speed * 3 ? 2200 : 0),
            width: b.r * 2,
            height: b.r * 2,
            borderRadius: "50%",
            background: b.c,
            opacity: 0.13,
            filter: "blur(38px)",
          }}
        />
      ))}
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.65) 100%)",
        }}
      />
    </AbsoluteFill>
  );
}

/* ---------- kinetic text ---------- */

function bigSize(text: string, max = 150, width = 920): number {
  const words = text.split(/\s+/);
  const longest = Math.max(...words.map((w) => w.length), 1);
  const total = text.length;
  // Roughly: one line holds width / (0.6 * size) characters; aim for at most 3 lines.
  const byWord = width / (0.62 * longest);
  const byTotal = (width * 3) / (0.62 * Math.max(total, 1));
  return Math.round(Math.max(64, Math.min(max, byWord, byTotal * 0.9)));
}

function Words({
  text,
  accent,
  size,
  color = paper,
  delay = 0,
  align = "center",
}: {
  text: string;
  accent?: string | undefined;
  size: number;
  color?: string;
  delay?: number;
  align?: CSSProperties["textAlign"];
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (URDU.test(text)) {
    const p = spring({ frame: frame - delay, fps, config: { damping: 18, stiffness: 120 } });
    return (
      <div
        dir="rtl"
        style={{
          fontFamily: FONT_UR,
          fontWeight: 700,
          fontSize: Math.round(size * 0.72),
          lineHeight: 1.9,
          color,
          textAlign: "center",
          opacity: p,
          transform: `scale(${1.12 - 0.12 * p})`,
          filter: `blur(${(1 - p) * 10}px)`,
        }}
      >
        {text}
      </div>
    );
  }
  const words = text.split(/\s+/);
  const acc = accent?.toUpperCase();
  return (
    <div
      style={{
        fontFamily: FONT_EN,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1.02,
        letterSpacing: -2,
        color,
        textAlign: align,
        textTransform: "uppercase",
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        columnGap: size * 0.26,
      }}
    >
      {words.map((w, i) => {
        const p = spring({
          frame: frame - delay - i * 4,
          fps,
          config: { damping: 14, stiffness: 170 },
        });
        const isAccent =
          acc !== undefined &&
          w.toUpperCase().replace(/[^A-Z0-9+?&-]/g, "") === acc.replace(/[^A-Z0-9+?&-]/g, "");
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${(1 - p) * 40}px) scale(${1.25 - 0.25 * p})`,
              filter: `blur(${(1 - p) * 12}px)`,
              color: isAccent ? orange : undefined,
              textShadow: isAccent
                ? `0 0 40px ${orange}88`
                : color === paper
                  ? "0 6px 30px rgba(0,0,0,0.45)"
                  : undefined,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

function Small({
  text,
  delay = 0,
  color = "rgba(255,255,255,0.78)",
}: {
  text: string;
  delay?: number;
  color?: string;
}) {
  const p = useSpring(delay, 20, 120);
  return (
    <div
      style={{
        fontFamily: FONT_EN,
        fontWeight: 600,
        fontSize: 42,
        letterSpacing: 6,
        textTransform: "uppercase",
        color,
        textAlign: "center",
        opacity: p,
        transform: `translateY(${(1 - p) * -20}px)`,
        marginBottom: 18,
      }}
    >
      {text}
    </div>
  );
}

function Sub({
  text,
  delay = 14,
  color = "rgba(255,255,255,0.85)",
}: {
  text: string;
  delay?: number;
  color?: string;
}) {
  const p = useSpring(delay, 20, 110);
  return (
    <div
      style={{
        fontFamily: FONT_EN,
        fontWeight: 600,
        fontSize: 38,
        lineHeight: 1.3,
        color,
        textAlign: "center",
        opacity: p,
        marginTop: 26,
      }}
    >
      {text}
    </div>
  );
}

function Caption({ b, top = 250 }: { b: PromoBeatTimed; top?: number }) {
  return (
    <div style={{ position: "absolute", top, left: 70, right: 70 }}>
      {b.small ? <Small text={b.small} /> : null}
      <Words text={b.big} accent={b.accent} size={bigSize(b.big, 120)} delay={4} />
      {b.sub ? <Sub text={b.sub} /> : null}
    </div>
  );
}

/* ---------- cards ---------- */

function Glass({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        background: "rgba(255,255,255,0.07)",
        border: "1.5px solid rgba(255,255,255,0.16)",
        borderRadius: 34,
        boxShadow: "0 40px 120px rgba(0,0,0,0.55)",
        backdropFilter: "blur(8px)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function ScreenCard({
  name,
  width = 540,
  top = 640,
  dim = false,
}: {
  name: string;
  width?: number;
  top?: number;
  dim?: boolean;
}) {
  const frame = useCurrentFrame();
  const p = useSpring(6, 18, 90);
  const ry = interpolate(frame, [0, 120], [-14, -4], clamp);
  return (
    <div
      style={{
        position: "absolute",
        top: top + (1 - p) * 160 - frame * 0.25,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        perspective: 1600,
        opacity: p,
      }}
    >
      <Img
        src={staticFile(`screens/${name}.png`)}
        style={{
          width,
          borderRadius: 40,
          border: "3px solid rgba(255,255,255,0.18)",
          boxShadow: `0 50px 140px rgba(0,0,0,0.6), 0 0 90px ${indigoBright}55`,
          transform: `rotateX(6deg) rotateY(${ry}deg) scale(${0.9 + 0.1 * p})`,
          filter: dim ? "brightness(0.38) saturate(1.2) blur(1.5px)" : undefined,
        }}
      />
    </div>
  );
}

function Chips({ items, top = 760 }: { items: readonly string[]; top?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 90,
        right: 90,
        display: "flex",
        flexDirection: "column",
        gap: 34,
        alignItems: "center",
      }}
    >
      {items.map((it, i) => {
        const p = spring({
          frame: frame - 14 - i * 9,
          fps,
          config: { damping: 13, stiffness: 160 },
        });
        return (
          <Glass
            key={it}
            style={{
              padding: "26px 52px",
              borderRadius: 999,
              fontFamily: FONT_EN,
              fontWeight: 800,
              fontSize: 54,
              color: paper,
              opacity: p,
              transform: `scale(${0.7 + 0.3 * p}) rotate(${(i % 2 ? 1 : -1) * (1 - p) * 6}deg)`,
              borderColor: i === 0 ? `${orange}99` : undefined,
            }}
          >
            {it}
          </Glass>
        );
      })}
    </div>
  );
}

function Terminal({ lines, top = 760 }: { lines: readonly string[]; top?: number }) {
  const frame = useCurrentFrame();
  const p = useSpring(6, 18, 110);
  let budget = Math.max(0, (frame - 14) * 1.6);
  return (
    <div style={{ position: "absolute", top: top + (1 - p) * 80, left: 70, right: 70, opacity: p }}>
      <div
        style={{
          background: "#0B0A12",
          borderRadius: 28,
          border: "1.5px solid rgba(255,255,255,0.12)",
          boxShadow: "0 40px 120px rgba(0,0,0,0.6)",
          padding: "28px 38px 40px",
        }}
      >
        <div style={{ display: "flex", gap: 14, marginBottom: 26 }}>
          {[red, amber, GREEN].map((c) => (
            <div key={c} style={{ width: 22, height: 22, borderRadius: 11, background: c }} />
          ))}
        </div>
        {lines.map((l, i) => {
          const shown = l.slice(0, Math.max(0, Math.floor(budget)));
          budget -= l.length + 6;
          const ok = l.startsWith("✓");
          const last = i === lines.length - 1 && !ok && !l.startsWith("$");
          return (
            <div
              key={i}
              style={{
                fontFamily: MONO,
                fontSize: 40,
                lineHeight: 1.6,
                color: ok ? GREEN : last ? amber : "rgba(255,255,255,0.88)",
                minHeight: 64,
                whiteSpace: "pre-wrap",
              }}
            >
              {shown}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Compare({ ok, unknown }: { ok: readonly string[]; unknown: readonly string[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const second = 48;
  const beam = interpolate(frame, [6, 30], [0, 1], clamp);
  const box = (t: string, i: number, start: number, good: boolean) => {
    const p = spring({
      frame: frame - start - i * 6,
      fps,
      config: { damping: 15, stiffness: 160 },
    });
    return (
      <div
        key={t}
        style={{
          fontFamily: FONT_EN,
          fontWeight: 800,
          fontSize: 44,
          padding: "18px 30px",
          borderRadius: 18,
          background: good ? paper : "transparent",
          color: good ? indigoNight : "rgba(255,255,255,0.75)",
          border: good ? "none" : `3px dashed ${red}`,
          opacity: p,
          transform: `scale(${0.8 + 0.2 * p})`,
        }}
      >
        {t}
      </div>
    );
  };
  return (
    <div style={{ position: "absolute", top: 640, left: 60, right: 60 }}>
      <div style={{ position: "relative", padding: "40px 0 40px 40px" }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 980 * beam,
            height: 300,
            background: `linear-gradient(90deg, rgba(255,240,200,0.55), rgba(255,240,200,0.0))`,
            clipPath: "polygon(0 45%, 100% 0, 100% 100%, 0 55%)",
          }}
        />
        <Small text="Jo maine socha" color={amber} />
        <div style={{ display: "flex", gap: 22, flexWrap: "wrap", position: "relative" }}>
          {ok.map((t, i) => box(t, i, 14, true))}
        </div>
      </div>
      <div
        style={{
          marginTop: 80,
          opacity: interpolate(frame, [second - 6, second + 6], [0, 1], clamp),
        }}
      >
        <Small text="Jo nahi socha" color="rgba(255,255,255,0.55)" />
        <div style={{ display: "flex", gap: 22, flexWrap: "wrap", justifyContent: "center" }}>
          {unknown.map((t, i) => box(t, i, second, false))}
        </div>
      </div>
    </div>
  );
}

function Checklist({ items }: { items: readonly string[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = useSpring(6, 18, 110);
  return (
    <div
      style={{
        position: "absolute",
        top: 700 + (1 - p) * 80,
        left: 70,
        right: 70,
        opacity: p,
        background: "#F7F5FB",
        borderRadius: 34,
        padding: "34px 40px",
        boxShadow: "0 40px 120px rgba(0,0,0,0.55)",
      }}
    >
      {items.map((t, i) => {
        const q = spring({
          frame: frame - 16 - i * 10,
          fps,
          config: { damping: 15, stiffness: 160 },
        });
        const done = t.endsWith("✓");
        return (
          <div
            key={t}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 22,
              padding: "18px 0",
              borderTop: i ? "1.5px solid #E4E0EE" : "none",
              opacity: q,
              transform: `translateX(${(1 - q) * 40}px)`,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                flexShrink: 0,
                background: done ? "#16A34A" : red,
                color: paper,
                fontFamily: FONT_EN,
                fontWeight: 800,
                fontSize: 34,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${q})`,
              }}
            >
              {done ? "✓" : "!"}
            </div>
            <div
              style={{
                fontFamily: FONT_EN,
                fontWeight: 600,
                fontSize: 40,
                color: indigoNight,
                lineHeight: 1.25,
              }}
            >
              {done ? t.slice(0, -1).trim() : t}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function KeyFix({ items, sub }: { items: readonly string[]; sub?: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const req = (t: string, i: number) => {
    const p = spring({ frame: frame - 12 - i * 30, fps, config: { damping: 15, stiffness: 150 } });
    const [path, key] = t.split("·").map((s) => s.trim());
    return (
      <div
        key={i}
        style={{
          background: "#FFF6E6",
          borderRadius: 18,
          padding: "16px 24px",
          fontFamily: MONO,
          fontSize: 34,
          color: indigoNight,
          opacity: p,
          transform: `translateX(${(1 - p) * -60}px)`,
        }}
      >
        <div>{path}</div>
        <div style={{ color: "#B45309", fontWeight: 700 }}>{key}</div>
      </div>
    );
  };
  const server = (i: number) => {
    const p = spring({ frame: frame - 26 - i * 30, fps, config: { damping: 15, stiffness: 150 } });
    return (
      <div key={i} style={{ fontFamily: MONO, fontSize: 32, lineHeight: 1.5, opacity: p }}>
        <span style={{ color: "#93C5FD" }}>{i === 0 ? "dlv-8f3a → new" : "dlv-8f3a → seen"}</span>
        <br />
        <span style={{ color: i === 0 ? GREEN : amber }}>
          {i === 0 ? "✓ delivered, cash Rs 3,500" : "↩ same result, nothing twice"}
        </span>
      </div>
    );
  };
  return (
    <div style={{ position: "absolute", top: 690, left: 60, right: 60 }}>
      <div style={{ display: "flex", gap: 26, alignItems: "stretch" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 22 }}>
          {items.map(req)}
        </div>
        <div
          style={{
            flex: 1,
            background: "#0B0A12",
            borderRadius: 24,
            padding: "22px 26px",
            border: "1.5px solid rgba(255,255,255,0.14)",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          <div
            style={{
              fontFamily: FONT_EN,
              fontWeight: 800,
              fontSize: 30,
              letterSpacing: 4,
              color: "rgba(255,255,255,0.6)",
            }}
          >
            SERVER
          </div>
          {server(0)}
          {server(1)}
        </div>
      </div>
      {sub ? <Sub text={sub} delay={70} /> : null}
    </div>
  );
}

/* ---------- mascot: an original cardboard parcel ---------- */

function Mascot({ mood }: { mood: "happy" | "worried" | "proud" }) {
  const frame = useCurrentFrame();
  const p = useSpring(10, 12, 120);
  const bob = Math.sin(frame / 7) * 8;
  const eyeH = mood === "worried" ? 34 : 46;
  return (
    <div
      style={{
        position: "absolute",
        right: 60,
        top: 1330 + bob + (1 - p) * 300,
        width: 250,
        height: 250,
        opacity: p,
        transform: `rotate(${mood === "worried" ? -6 : 4}deg)`,
      }}
    >
      <svg viewBox="0 0 200 200" width={250} height={250}>
        <polygon points="30,60 100,30 170,60 100,90" fill="#E0A766" />
        <polygon points="30,60 100,90 100,180 30,150" fill="#C98A4B" />
        <polygon points="170,60 100,90 100,180 170,150" fill="#B37636" />
        <polygon points="62,46 132,76 138,73 68,43" fill="#F2DDB3" />
        <rect x="44" y="96" width="12" height={eyeH * 0.6} rx="6" fill="#2B1607" />
        <rect x="74" y="104" width="12" height={eyeH * 0.6} rx="6" fill="#2B1607" />
        {mood === "worried" ? (
          <path
            d="M50 150 Q66 138 84 150"
            stroke="#2B1607"
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M48 140 Q66 158 86 142"
            stroke="#2B1607"
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
          />
        )}
        {mood === "proud" ? (
          <text x="120" y="40" fontSize="34" fill={amber}>
            ✦
          </text>
        ) : null}
        {mood === "worried" ? (
          <text x="120" y="48" fontSize="40" fill={red} fontWeight="800">
            ?
          </text>
        ) : null}
      </svg>
    </div>
  );
}

/* ---------- full-screen beats (teaser) ---------- */

function Flash({ b }: { b: PromoBeatTimed }) {
  const frame = useCurrentFrame();
  const light = b.tone === "light";
  const track = interpolate(frame, [0, 24], [18, 2], clamp);
  const jitter = light && frame < 8 ? ((frame * 37) % 11) - 5 : 0;
  return (
    <AbsoluteFill>
      <Backdrop tone={light ? "light" : "dark"} />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: 80 }}>
        <div style={{ transform: `translateX(${jitter * 3}px)`, letterSpacing: track }}>
          <Words
            text={b.big}
            accent={b.accent}
            size={bigSize(b.big, 118)}
            color={light ? indigoNight : paper}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function Search({ text }: { text: string }) {
  const frame = useCurrentFrame();
  const typed = text.slice(0, Math.max(0, Math.floor((frame - 10) / 3)));
  const caret = Math.floor(frame / 8) % 2 === 0;
  const p = useSpring(0, 16, 120);
  return (
    <AbsoluteFill>
      <Backdrop tone="light" />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            width: 860,
            height: 132,
            borderRadius: 999,
            background: "#0F0B18",
            boxShadow: "0 30px 80px rgba(15,3,41,0.35)",
            display: "flex",
            alignItems: "center",
            padding: "0 48px",
            gap: 28,
            transform: `scale(${0.85 + 0.15 * p})`,
            opacity: p,
          }}
        >
          <svg width="52" height="52" viewBox="0 0 24 24">
            <circle cx="10" cy="10" r="7" stroke="#FFFFFF" strokeWidth="2.5" fill="none" />
            <line
              x1="15.5"
              y1="15.5"
              x2="21"
              y2="21"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          <div
            style={{
              fontFamily: FONT_EN,
              fontWeight: 600,
              fontSize: 56,
              color: paper,
              letterSpacing: 8,
              textTransform: "uppercase",
            }}
          >
            {typed}
            <span style={{ opacity: caret ? 1 : 0, color: orange }}>|</span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function LogoPlate({ width = 760, delay = 0 }: { width?: number; delay?: number }) {
  const frame = useCurrentFrame();
  const p = useSpring(delay, 14, 110);
  const sweep = interpolate(frame, [delay + 10, delay + 40], [-120, 220], clamp);
  return (
    <div
      style={{
        position: "relative",
        background: paper,
        borderRadius: 40,
        padding: "44px 56px",
        boxShadow: `0 0 120px ${orange}55, 0 40px 100px rgba(0,0,0,0.5)`,
        transform: `scale(${0.6 + 0.4 * p})`,
        opacity: p,
        overflow: "hidden",
      }}
    >
      <Img src={staticFile("brand/logo-light.png")} style={{ width, display: "block" }} />
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: `${sweep}%`,
          width: "30%",
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.8), transparent)",
          transform: "skewX(-20deg)",
        }}
      />
    </div>
  );
}

function Logo({ b }: { b: PromoBeatTimed }) {
  const frame = useCurrentFrame();
  const glow = 0.6 + 0.4 * Math.sin(frame / 6);
  const titled = b.big.toUpperCase() !== "RAFTAAR";
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill
        style={{ justifyContent: "center", alignItems: "center", gap: 80, paddingBottom: 200 }}
      >
        <LogoPlate width={titled ? 620 : 760} />
        {titled ? (
          <div style={{ textShadow: `0 0 ${40 * glow}px ${paper}`, padding: "0 60px" }}>
            <Words text={b.big} size={bigSize(b.big, 128)} delay={18} />
          </div>
        ) : null}
        {b.sub ? <Sub text={b.sub} delay={34} /> : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function Cities({ b }: { b: PromoBeatTimed }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Backdrop />
      <Caption b={b} top={330} />
      <div
        style={{
          position: "absolute",
          top: 760,
          left: 70,
          right: 70,
          display: "flex",
          flexWrap: "wrap",
          gap: 24,
          justifyContent: "center",
        }}
      >
        {(b.items ?? []).map((c, i) => {
          const p = spring({
            frame: frame - 12 - i * 6,
            fps,
            config: { damping: 14, stiffness: 170 },
          });
          return (
            <Glass
              key={c}
              style={{
                padding: "20px 38px",
                borderRadius: 999,
                opacity: p,
                transform: `scale(${0.6 + 0.4 * p})`,
              }}
            >
              <span style={{ fontFamily: FONT_EN, fontWeight: 800, fontSize: 46, color: paper }}>
                {c}
              </span>
            </Glass>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

function End({ b }: { b: PromoBeatTimed }) {
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill
        style={{ justifyContent: "center", alignItems: "center", gap: 40, padding: "0 70px 260px" }}
      >
        <LogoPlate width={520} />
        <div style={{ marginTop: 40 }}>
          <Words text={b.big} accent={b.accent} size={bigSize(b.big, 132)} delay={10} />
        </div>
        {b.sub ? <Sub text={b.sub} delay={22} /> : null}
        {b.items?.[0] ? (
          <div
            style={{
              marginTop: 20,
              background: paper,
              color: indigoNight,
              fontFamily: FONT_EN,
              fontWeight: 800,
              fontSize: 40,
              padding: "18px 40px",
              borderRadius: 999,
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                background: red,
                display: "inline-block",
              }}
            />
            {b.items[0]}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

/* ---------- one beat ---------- */

function Beat({ b, badge }: { b: PromoBeatTimed; badge?: string | undefined }) {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, 10], [1.05, 1], clamp);
  const fade = interpolate(frame, [0, 5], [0, 1], clamp);
  let body: ReactNode;
  switch (b.kind) {
    case "flash":
      body = <Flash b={b} />;
      break;
    case "search":
      body = <Search text={b.big} />;
      break;
    case "logo":
      body = <Logo b={b} />;
      break;
    case "cities":
      body = <Cities b={b} />;
      break;
    case "end":
      body = <End b={b} />;
      break;
    case "screen":
      body = b.small ? (
        <AbsoluteFill>
          <Backdrop />
          <ScreenCard name={b.screen ?? "home"} />
          <Caption b={b} top={210} />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill>
          <Backdrop />
          <ScreenCard name={b.screen ?? "home"} width={760} top={300} dim />
          <AbsoluteFill
            style={{ justifyContent: "center", alignItems: "center", paddingBottom: 180 }}
          >
            <Words text={b.big} size={150} />
          </AbsoluteFill>
        </AbsoluteFill>
      );
      break;
    case "chips":
      body = (
        <AbsoluteFill>
          <Backdrop />
          <Caption b={b} top={300} />
          <Chips items={b.items ?? []} top={820} />
        </AbsoluteFill>
      );
      break;
    case "terminal":
      body = (
        <AbsoluteFill>
          <Backdrop />
          <Caption b={b} top={300} />
          <Terminal lines={b.items ?? []} top={760} />
        </AbsoluteFill>
      );
      break;
    case "compare":
      body = (
        <AbsoluteFill>
          <Backdrop />
          <Caption b={b} top={260} />
          <Compare ok={b.items ?? []} unknown={b.items2 ?? []} />
        </AbsoluteFill>
      );
      break;
    case "checklist":
      body = (
        <AbsoluteFill>
          <Backdrop />
          <Caption b={b} top={260} />
          <Checklist items={b.items ?? []} />
        </AbsoluteFill>
      );
      break;
    case "keyfix":
      body = (
        <AbsoluteFill>
          <Backdrop />
          <Caption b={b} top={270} />
          <KeyFix items={b.items ?? []} />
        </AbsoluteFill>
      );
      break;
    default:
      body = (
        <AbsoluteFill>
          <Backdrop />
          <AbsoluteFill style={{ justifyContent: "center", padding: "0 70px 260px" }}>
            {b.small ? <Small text={b.small} /> : null}
            <Words text={b.big} accent={b.accent} size={bigSize(b.big, 150)} delay={4} />
            {b.sub ? <Sub text={b.sub} /> : null}
          </AbsoluteFill>
        </AbsoluteFill>
      );
  }
  const showBadge = badge && !["flash", "search", "logo", "end"].includes(b.kind);
  return (
    <AbsoluteFill style={{ opacity: fade, transform: `scale(${zoom})` }}>
      {body}
      {b.mascot ? <Mascot mood={b.mascot} /> : null}
      {showBadge ? (
        <div
          style={{
            position: "absolute",
            top: 96,
            left: 70,
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontFamily: FONT_EN,
            fontWeight: 800,
            fontSize: 30,
            letterSpacing: 3,
            color: paper,
            background: "rgba(255,255,255,0.08)",
            border: "1.5px solid rgba(255,255,255,0.18)",
            padding: "12px 26px",
            borderRadius: 999,
          }}
        >
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              background: red,
              display: "inline-block",
            }}
          />
          {badge}
        </div>
      ) : null}
    </AbsoluteFill>
  );
}

export function Promo(props: PromoProps) {
  const { durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = promoTiming(props.beats);
  const voiced = props.beats.some((b) => b.file);
  const musicVol = interpolate(
    frame,
    [0, 15, durationInFrames - 40, durationInFrames - 1],
    [0, props.musicVolume, props.musicVolume, 0],
    clamp,
  );
  return (
    <AbsoluteFill style={{ background: "#06020F" }}>
      <Audio src={staticFile(props.musicFile)} volume={voiced ? musicVol : Math.max(musicVol, 0)} />
      {props.beats.map((b, i) => (
        <Sequence key={i} from={t.starts[i] ?? 0} durationInFrames={t.lengths[i] ?? 1}>
          <Beat b={b} badge={props.badge} />
          {b.file ? (
            <Sequence from={VOICE_LEAD}>
              <Audio src={staticFile(b.file)} />
            </Sequence>
          ) : null}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
