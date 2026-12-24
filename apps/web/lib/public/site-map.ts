/**
 * Public pages listed in sitemap.xml, and the private areas search engines must not index.
 * One list so robots.txt and the sitemap never disagree.
 */
export const SITE_URL = "https://raftaarexpress.pk";

/** Last time public page content changed; bump when the copy changes (sitemap lastmod). */
export const SITE_UPDATED = "2026-12-23";

export interface PublicPage {
  readonly path: string;
  readonly priority: number;
  readonly changeFrequency: "weekly" | "monthly" | "yearly";
  /** Unique search description, under ~160 characters. */
  readonly description: string;
}

export const PUBLIC_PAGES: readonly PublicPage[] = [
  {
    path: "/",
    priority: 1,
    changeFrequency: "weekly",
    description:
      "Courier for online sellers in Pakistan: home pickup by a verified rider, a delivery code at the door and cash on delivery paid out with a bank slip.",
  },
  {
    path: "/track",
    priority: 0.9,
    changeFrequency: "monthly",
    description:
      "Track a Raftaar Express parcel with its tracking number (REPK…) and see every step from pickup to delivery.",
  },
  {
    path: "/send",
    priority: 0.9,
    changeFrequency: "monthly",
    description:
      "Book a home pickup anywhere we serve in Pakistan. No account needed; pay the rider at pickup.",
  },
  {
    path: "/rates",
    priority: 0.9,
    changeFrequency: "monthly",
    description:
      "Raftaar Express delivery rates: same city from Rs 157 for 0.5 kg, all charges included. Same-province and other-province prices up to 2 kg.",
  },
  {
    path: "/market",
    priority: 0.7,
    changeFrequency: "weekly",
    description:
      "Raftaar marketplace: shop from Pakistani sellers whose stock is already at our hubs. Pay cash on delivery; see the delivery day before you order.",
  },
  {
    path: "/cities",
    priority: 0.8,
    changeFrequency: "weekly",
    description:
      "Raftaar Express cities and pickup points: Islamabad, Rawalpindi, Wah Cantt, Hasan Abdal, Peshawar, Karak, Multan, Rahim Yar Khan, Khanpur, Liaquatpur.",
  },
  {
    path: "/faq",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Answers about tracking, the delivery code, rates, COD payouts to sellers, home pickup and joining Raftaar Express as a rider or outlet.",
  },
  {
    path: "/about",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "About Raftaar Express: a Pakistani courier for online sellers with verified riders, a code at every door and COD paid with a bank slip.",
  },
  {
    path: "/careers",
    priority: 0.8,
    changeFrequency: "weekly",
    description:
      "Jobs and freelance work at Raftaar Express: riders, hub and outlet staff, office and support, shop partners.",
  },
  {
    path: "/status",
    priority: 0.3,
    changeFrequency: "weekly",
    description:
      "Live system status of Raftaar Express: bookings, website, tracking updates, emails and seller payouts.",
  },
  {
    path: "/newsroom",
    priority: 0.7,
    changeFrequency: "weekly",
    description:
      "News, launches and city updates from Raftaar Express, the Pakistani courier for online sellers.",
  },
  {
    path: "/join",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Become a Raftaar Express rider, open an outlet in your shop or run a hub in your city.",
  },
  {
    path: "/join/rider",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Ride with Raftaar Express: deliver parcels near home, get paid per delivery and see your earnings in the rider app.",
  },
  {
    path: "/join/outlet",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Turn your shop into a Raftaar Express outlet: accept parcels from customers nearby and earn on every booking.",
  },
  {
    path: "/join/hub",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Run a Raftaar Express hub in your city: sort parcels, manage riders and grow with a Pakistani courier network.",
  },
  {
    path: "/our-story",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Why Raftaar Express started: a seller's late parcels, field research with couriers and sellers, the first parcels on 22 January 2026, and work for every home.",
  },
  {
    path: "/guides",
    priority: 0.8,
    changeFrequency: "weekly",
    description:
      "Guides for online sellers, buyers and riders in Pakistan: tax deducted from COD, reducing returns, the delivery code, packing, bulk booking and rider work.",
  },
  {
    path: "/press",
    priority: 0.5,
    changeFrequency: "monthly",
    description:
      "Raftaar Express press kit: quick facts, company description, logo download, media contact and a ready link or badge for your website.",
  },
  {
    path: "/investors",
    priority: 0.7,
    changeFrequency: "monthly",
    description:
      "Invest in or partner with Raftaar Express, a Pakistani courier built for online sellers: verified riders, a delivery code at the door and COD paid with a bank slip.",
  },
  {
    path: "/contact",
    priority: 0.6,
    changeFrequency: "yearly",
    description:
      "Call, WhatsApp or email Raftaar Express, and follow us on Facebook, Instagram, LinkedIn, YouTube and TikTok.",
  },
  {
    path: "/privacy",
    priority: 0.3,
    changeFrequency: "yearly",
    description: "How Raftaar Express collects, uses and protects personal data.",
  },
  {
    path: "/terms",
    priority: 0.3,
    changeFrequency: "yearly",
    description: "The terms for booking, sending and receiving parcels with Raftaar Express.",
  },
];

export const PRIVATE_PATHS = [
  "/send/bookings",
  "/apply/",
  "/seller",
  "/admin",
  "/staff",
  "/design",
  "/c/",
  "/m/",
  "/b/",
  "/api/",
] as const;
