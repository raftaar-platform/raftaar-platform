import { citySlug, LIVE_CITIES } from "../lib/public/public-info";
import { describe, expect, it } from "vitest";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import { GUIDES } from "../lib/public/guides";
import { PRIVACY, TERMS } from "../lib/public/legal";
import { PRIVATE_PATHS, PUBLIC_PAGES } from "../lib/public/site-map";

describe("search engines", () => {
  it("robots.txt hides private areas and points to the sitemap", () => {
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule?.disallow).toEqual(expect.arrayContaining(["/seller", "/admin"]));
    expect(r.sitemap).toBe("https://raftaarexpress.pk/sitemap.xml");
  });

  it("the sitemap lists every public page and no private one", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    expect(urls).toHaveLength(PUBLIC_PAGES.length + GUIDES.length + LIVE_CITIES.length);
    expect(urls).toEqual(expect.arrayContaining(LIVE_CITIES.map((c) => `/cities/${citySlug(c)}`)));
    expect(urls).toEqual(expect.arrayContaining(GUIDES.map((g) => `/guides/${g.slug}`)));
    expect(urls).toEqual(expect.arrayContaining(["/", "/track", "/privacy", "/terms"]));
    for (const p of PRIVATE_PATHS) expect(urls.some((u) => u.startsWith(p))).toBe(false);
  });
});

describe("legal pages", () => {
  it("have a date, a summary and sections with text", () => {
    for (const doc of [PRIVACY, TERMS]) {
      expect(doc.updated).toMatch(/\d{4}$/);
      expect(doc.summary.length).toBeGreaterThan(40);
      expect(doc.sections.length).toBeGreaterThan(4);
      for (const s of doc.sections) expect(s.paragraphs.length).toBeGreaterThan(0);
    }
  });

  it("terms quote the COD limits set for the risk tiers (ADR 0009)", () => {
    const cod = TERMS.sections.find((s) => s.heading === "Cash on delivery");
    expect(cod?.paragraphs.join(" ")).toContain("Rs 10,000");
    expect(cod?.paragraphs.join(" ")).toContain("Rs 30,000");
  });

  it("privacy says only essential cookies are used", () => {
    const c = PRIVACY.sections.find((s) => s.heading === "Cookies");
    expect(c?.paragraphs.join(" ")).toMatch(/only essential cookies/);
  });
});
