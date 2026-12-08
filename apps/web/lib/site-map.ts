/**
 * Public pages listed in sitemap.xml, and the private areas search engines must not index.
 * One list so robots.txt and the sitemap never disagree.
 */
export const SITE_URL = "https://raftaarexpress.pk";

export const PUBLIC_PAGES = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/track", priority: 0.9, changeFrequency: "monthly" },
  { path: "/send", priority: 0.9, changeFrequency: "monthly" },
  { path: "/careers", priority: 0.8, changeFrequency: "weekly" },
  { path: "/newsroom", priority: 0.7, changeFrequency: "weekly" },
  { path: "/join", priority: 0.7, changeFrequency: "monthly" },
  { path: "/join/rider", priority: 0.7, changeFrequency: "monthly" },
  { path: "/join/outlet", priority: 0.7, changeFrequency: "monthly" },
  { path: "/join/hub", priority: 0.7, changeFrequency: "monthly" },
  { path: "/investors", priority: 0.7, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.6, changeFrequency: "yearly" },
  { path: "/login", priority: 0.5, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
] as const;

export const PRIVATE_PATHS = [
  "/send/bookings",
  "/apply/",
  "/seller",
  "/admin",
  "/staff",
  "/design",
  "/c/",
  "/api/",
] as const;
