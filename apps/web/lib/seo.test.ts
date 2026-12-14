import { describe, expect, it } from "vitest";
import { courierServiceLd, ldJson, organizationLd, pageMeta, websiteLd } from "./seo";
import { PRIVATE_PATHS, PUBLIC_PAGES } from "./site-map";

describe("pageMeta", () => {
  it("gives every public page a canonical and its own description", () => {
    const seen = new Set<string>();
    for (const p of PUBLIC_PAGES) {
      const m = pageMeta(p.path);
      expect(m.alternates?.canonical).toBe(p.path);
      expect(p.description.length).toBeGreaterThan(40);
      expect(p.description.length).toBeLessThanOrEqual(170);
      expect(seen.has(p.description)).toBe(false);
      seen.add(p.description);
    }
  });
  it("throws for an unknown page", () => {
    expect(() => pageMeta("/nope")).toThrow();
  });
  it("keeps sign-in and private areas out of the sitemap", () => {
    const paths = PUBLIC_PAGES.map((p) => p.path);
    expect(paths).not.toContain("/login");
    for (const priv of PRIVATE_PATHS) expect(paths.some((p) => p.startsWith(priv))).toBe(false);
  });
});

describe("structured data", () => {
  it("links website and service to the organization", () => {
    const org = organizationLd();
    expect(org["@type"]).toBe("Organization");
    expect((websiteLd().publisher as { "@id": string })["@id"]).toBe(org["@id"]);
    expect((courierServiceLd().provider as { "@id": string })["@id"]).toBe(org["@id"]);
  });
  it("escapes < so the script tag cannot be closed", () => {
    expect(ldJson({ a: "</script>" })).not.toContain("</");
  });
});

describe("faqLd", () => {
  it("builds a FAQPage with one question per entry", async () => {
    const { faqLd } = await import("./seo");
    const { FAQS } = await import("./public-info");
    const ld = faqLd(FAQS);
    expect(ld["@type"]).toBe("FAQPage");
    expect((ld.mainEntity as unknown[]).length).toBe(FAQS.length);
  });
});
