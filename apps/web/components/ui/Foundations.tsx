import { color, elevation, tone, type, typeUrdu } from "@raftaar/tokens";
import { Card } from "./Card";

/** Design tokens shown on /design (T-510): colours, status tones, type, elevation, motion. */
export function Foundations({ lang }: { readonly lang: "en" | "ur" }) {
  const ur = lang === "ur";
  const brand: [string, string][] = [
    ["Indigo", color.indigo],
    ["Red (action)", color.redStrong],
    ["Orange", color.orange],
    ["Ink", color.ink],
    ["Page", color.page],
  ];
  const scale = ur ? typeUrdu : type;
  return (
    <Card
      title={
        ur ? "بنیادی اصول: رنگ، لکھائی، سایہ، حرکت" : "Foundations: colour, type, elevation, motion"
      }
    >
      <div className="rx-found">
        <div className="rx-found__row">
          {brand.map(([n, hex]) => (
            <div key={n} className="rx-found__swatch">
              <span style={{ background: hex }} aria-hidden="true" />
              <b>{n}</b>
              <code className="rx-ltr">{hex}</code>
            </div>
          ))}
        </div>
        <div className="rx-found__row">
          {Object.entries(tone).map(([k, v]) => (
            <span key={k} className="rx-found__tone" style={{ color: v.fg, background: v.bg }}>
              {k}
            </span>
          ))}
        </div>
        <div className="rx-found__type">
          {Object.entries(scale).map(([k, [size, lh]]) => (
            <p key={k} style={{ fontSize: size, lineHeight: lh, margin: 0 }}>
              <span className="rx-muted rx-ltr" style={{ fontSize: 12 }}>
                {k} {size}/{lh}
              </span>{" "}
              {ur ? "رفتار ایکسپریس" : "Raftaar Express"}
            </p>
          ))}
        </div>
        <div className="rx-found__row">
          {Object.entries(elevation).map(([k, v]) => (
            <div key={k} className="rx-found__elev" style={{ boxShadow: v }}>
              <span className="rx-ltr">elev {k}</span>
            </div>
          ))}
          <div className="rx-found__elev rx-found__motion">
            <span>{ur ? "حرکت 200ms" : "motion 200ms"}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}
