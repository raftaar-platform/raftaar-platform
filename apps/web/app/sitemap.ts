import type { MetadataRoute } from "next";
import { GUIDES } from "../lib/public/guides";
import { PUBLIC_PAGES, SITE_UPDATED, SITE_URL } from "../lib/public/site-map";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = PUBLIC_PAGES.map((p) => ({
    url: `${SITE_URL}${p.path === "/" ? "" : p.path}`,
    lastModified: SITE_UPDATED,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
  const guides = GUIDES.map((g) => ({
    url: `${SITE_URL}/guides/${g.slug}`,
    lastModified: g.updated,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));
  return [...pages, ...guides];
}
