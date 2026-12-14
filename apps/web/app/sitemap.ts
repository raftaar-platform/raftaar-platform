import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE_UPDATED, SITE_URL } from "../lib/site-map";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({
    url: `${SITE_URL}${p.path === "/" ? "" : p.path}`,
    lastModified: SITE_UPDATED,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
