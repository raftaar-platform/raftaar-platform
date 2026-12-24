import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { color, contrast, elevation, motion, textPairs, touch } from "../src/index.js";

const css = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8");
const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

describe("design tokens (T-035)", () => {
  it("CSS variables match the TypeScript colours", () => {
    for (const [name, hex] of Object.entries(color)) {
      expect(css.toLowerCase(), name).toContain(`--rx-${kebab(name)}: ${hex.toLowerCase()};`);
    }
  });

  it("motion, elevation and touch tokens match the CSS (T-510)", () => {
    for (const [k, v] of Object.entries(motion)) {
      const name = k.startsWith("ease")
        ? `--rx-ease-${kebab(k.slice(4)).slice(1)}`
        : `--rx-motion-${k}`;
      expect(css, k).toContain(`${name}: ${v};`);
    }
    for (const [k, v] of Object.entries(elevation))
      expect(css, `elev ${k}`).toContain(`--rx-elev-${k}: ${v};`);
    expect(css).toContain(`--rx-touch: ${touch.public};`);
    expect(css).toContain(`--rx-touch-field: ${touch.field};`);
    expect(css).toContain("prefers-reduced-motion");
  });

  it("uses the logo's colours", () => {
    expect(color.indigo).toBe("#2E0970");
    expect(color.red).toBe("#EC0702");
    expect(color.orange).toBe("#FF7705");
  });

  it("every text colour pair is readable (WCAG AA 4.5:1)", () => {
    for (const [label, fg, bg] of textPairs) {
      expect(contrast(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("contrast maths matches known values", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });
});
