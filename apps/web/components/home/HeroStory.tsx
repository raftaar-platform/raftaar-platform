"use client";

import { useEffect, useRef, useState } from "react";
import { iso, isoBox, isoTile, nextScene } from "../../lib/shared/iso";

/** The five-step Raftaar story (T-164): order → city stock → branded packing → delivery → COD. */
const SCENES = [
  {
    title: "Order comes in",
    en: "A buyer orders on the Raftaar marketplace, or from a shop in their own area.",
    ur: "خریدار رفتار مارکیٹ پلیس یا اپنے علاقے کی دکان سے آرڈر کرتا ہے",
  },
  {
    title: "Stock is already in the city",
    en: "The seller's stock waits in the Raftaar warehouse in that city. Islamabad first.",
    ur: "سیلر کا سامان پہلے سے شہر کے رفتار ویئر ہاؤس میں موجود ہے",
  },
  {
    title: "Packed in the seller's brand",
    en: "We pick and pack the order in the seller's own branded box.",
    ur: "آرڈر سیلر کی اپنی برانڈنگ کے ساتھ پیک ہوتا ہے",
  },
  {
    title: "Delivered within hours",
    en: "A verified rider delivers in the same city within hours. Other cities go by bus.",
    ur: "تصدیق شدہ رائیڈر چند گھنٹوں میں پہنچاتا ہے، دوسرے شہر بس سے",
  },
  {
    title: "Cash reaches the seller fast",
    en: "The buyer pays cash at the door and the money is paid out to the seller quickly.",
    ur: "COD کی رقم تیزی سے سیلر تک پہنچتی ہے",
  },
] as const;

const STEP_MS = 4500;

type Shade = readonly [string, string, string];
const INDIGO: Shade = ["#6b3fd4", "#3d138c", "#2a0a66"];
const ORANGE: Shade = ["#ffb066", "#ff7705", "#d45f00"];
const RED: Shade = ["#ff5a55", "#ec0702", "#b30400"];
const STONE: Shade = ["#f3eefc", "#cfc4e8", "#a99bc9"];

function Box({
  x,
  y,
  w,
  d,
  h,
  c,
}: {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly c: Shade;
}) {
  const b = isoBox(x, y, w, d, h);
  return (
    <g>
      <polygon points={b.left} fill={c[1]} />
      <polygon points={b.right} fill={c[2]} />
      <polygon points={b.top} fill={c[0]} />
    </g>
  );
}

function Move({
  from,
  to,
  className,
  children,
}: {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly className: string;
  readonly children: React.ReactNode;
}) {
  const style = {
    "--x0": `${from[0]}px`,
    "--y0": `${from[1]}px`,
    "--x1": `${to[0]}px`,
    "--y1": `${to[1]}px`,
  } as React.CSSProperties;
  return (
    <g className={`rx-move ${className}`} style={style}>
      {children}
    </g>
  );
}

function Scene() {
  const shopTop = iso(30, 25, 40);
  const houseTop = iso(165, 165, 38);
  return (
    <svg className="rx-story__svg" viewBox="-200 -90 400 300" aria-hidden="true" focusable="false">
      {/* ground and roads */}
      <polygon points={isoTile(0, 0, 200, 200)} fill="#24095a" />
      <polygon points={isoTile(0, 120, 200, 16)} fill="#3a1680" />
      <polygon points={isoTile(70, 0, 14, 200)} fill="#3a1680" />
      <polygon points={isoTile(0, 186, 200, 14)} fill="#4a1d99" />

      {/* 1 · shop / marketplace */}
      <g data-s="0" className="rx-story__place">
        <Box x={10} y={10} w={40} d={30} h={26} c={STONE} />
        <Box x={8} y={38} w={44} d={6} h={30} c={ORANGE} />
        <g className="rx-ping" transform={`translate(${shopTop[0]} ${shopTop[1] - 18})`}>
          <rect x={-9} y={-15} width={18} height={30} rx={4} fill="#fff" />
          <rect x={-6} y={-10} width={12} height={14} rx={2} fill="#ec0702" />
          <circle r={2} cy={9} fill="#2a0a66" />
        </g>
      </g>

      {/* 2 · city warehouse */}
      <g data-s="1" className="rx-story__place">
        <Box x={95} y={10} w={80} d={50} h={44} c={INDIGO} />
        <Box x={100} y={62} w={22} d={14} h={12} c={ORANGE} />
        <Box x={126} y={62} w={22} d={14} h={18} c={ORANGE} />
        <Box x={152} y={62} w={18} d={14} h={9} c={ORANGE} />
      </g>

      {/* 3 · branded packing */}
      <g data-s="2" className="rx-story__place">
        <Box x={100} y={88} w={40} d={20} h={8} c={STONE} />
        <g className="rx-bounce">
          <Box x={112} y={92} w={14} d={12} h={20} c={RED} />
        </g>
      </g>

      {/* 4 · buyer's home, rider and bus */}
      <g data-s="3" className="rx-story__place">
        <Box x={150} y={150} w={30} d={30} h={30} c={STONE} />
        <Box x={150} y={150} w={30} d={30} h={4} c={INDIGO} />
        <Move from={iso(100, 128, 0)} to={iso(165, 128, 0)} className="rx-ride">
          <Box x={-6} y={-4} w={12} d={8} h={10} c={RED} />
          <circle cx={0} cy={-16} r={4} fill="#ffb066" />
        </Move>
        <Move from={iso(-10, 193, 0)} to={iso(150, 193, 0)} className="rx-bus">
          <Box x={-18} y={-5} w={36} d={10} h={14} c={ORANGE} />
        </Move>
      </g>

      {/* 5 · cash back to the seller */}
      <g data-s="4" className="rx-story__place">
        <Move
          from={[houseTop[0], houseTop[1] - 8]}
          to={[shopTop[0], shopTop[1] - 30]}
          className="rx-cash"
        >
          <circle r={11} fill="#18a957" />
          <text y={4} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff">
            Rs
          </text>
        </Move>
      </g>
    </svg>
  );
}

export function HeroStory() {
  const [scene, setScene] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(true);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return () => mq.removeEventListener("change", sync);
    }
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), {
      threshold: 0.25,
    });
    io.observe(el);
    return () => {
      mq.removeEventListener("change", sync);
      io.disconnect();
    };
  }, []);

  const running = visible && !paused && !still;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setScene((s) => nextScene(s, SCENES.length)), STEP_MS);
    return () => window.clearTimeout(t);
  }, [running, scene]);

  const current = SCENES[scene] ?? SCENES[0];
  return (
    <section
      ref={ref}
      className={`rx-story${running ? " is-running" : ""}`}
      data-scene={scene}
      aria-labelledby="rx-story-title"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="rx-story__stage">
        <Scene />
      </div>
      <div className="rx-container rx-section rx-story__copy">
        <span className="rx-badge">
          <span className="rx-dot" aria-hidden="true" />
          Coming city by city · Islamabad first
        </span>
        <h2 id="rx-story-title" className="rx-h2 rx-story__h">
          From order to cash, in hours.
        </h2>
        <div className="rx-story__caption" aria-live="polite">
          <p className="rx-story__step">
            {scene + 1} / {SCENES.length} · {current.title}
          </p>
          <p className="rx-story__en">{current.en}</p>
          <p className="rx-urdu rx-story__ur" lang="ur" dir="rtl">
            {current.ur}
          </p>
        </div>
        <ol className="rx-story__dots">
          {SCENES.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                className="rx-story__dot"
                aria-current={i === scene ? "step" : undefined}
                aria-label={`${i + 1}. ${s.title}`}
                onClick={() => setScene(i)}
              >
                <span style={{ animationDuration: `${STEP_MS}ms` }} />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
