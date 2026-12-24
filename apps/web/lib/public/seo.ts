/** SEO helpers: per-page metadata and JSON-LD structured data. Pure, no I/O. */
import type { Metadata } from "next";
import { CONTACT, SOCIAL } from "./contact";
import { PUBLIC_PAGES, SITE_URL } from "./site-map";

export const SERVED_CITIES = [
  "Islamabad",
  "Rawalpindi",
  "Wah Cantt",
  "Hasan Abdal",
  "Peshawar",
  "Karak",
  "Multan",
  "Rahim Yar Khan",
  "Khanpur",
  "Liaquatpur",
] as const;

/** Description and canonical URL for a public page listed in site-map.ts. */
export function pageMeta(path: string, title?: string): Metadata {
  const page = PUBLIC_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`pageMeta: ${path} is not in PUBLIC_PAGES`);
  const url = path === "/" ? SITE_URL : `${SITE_URL}${path}`;
  return {
    ...(title ? { title } : {}),
    description: page.description,
    alternates: { canonical: path },
    openGraph: {
      url,
      siteName: "Raftaar Express",
      locale: "en_PK",
      type: "website",
      ...(title ? { title } : {}),
      description: page.description,
    },
  };
}

const ORG_ID = `${SITE_URL}/#organization`;

export function organizationLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: "Raftaar Express",
    alternateName: "رفتار ایکسپریس",
    url: SITE_URL,
    logo: `${SITE_URL}/brand/apple-icon.png`,
    email: CONTACT.email,
    ...(CONTACT.phone ? { telephone: CONTACT.phone } : {}),
    sameAs: SOCIAL.map((s) => s.href),
    areaServed: SERVED_CITIES.map((name) => ({ "@type": "City", name })),
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer service",
        email: CONTACT.email,
        ...(CONTACT.phone ? { telephone: CONTACT.phone } : {}),
        availableLanguage: ["en", "ur"],
        areaServed: "PK",
      },
    ],
  };
}

export function websiteLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: "Raftaar Express",
    url: SITE_URL,
    inLanguage: ["en", "ur"],
    publisher: { "@id": ORG_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/track?awb={awb}`,
      "query-input": "required name=awb",
    },
  };
}

export function courierServiceLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: "Courier and cash-on-delivery parcel service",
    name: "Raftaar Express courier",
    provider: { "@id": ORG_ID },
    areaServed: SERVED_CITIES.map((name) => ({ "@type": "City", name })),
    description:
      "Home pickup by a verified rider, a delivery code at the door and cash on delivery paid out to sellers with a bank slip.",
    url: SITE_URL,
  };
}

export function faqLd(
  faqs: ReadonlyArray<{ readonly q: { readonly en: string }; readonly a: { readonly en: string } }>,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q.en,
      acceptedAnswer: { "@type": "Answer", text: f.a.en },
    })),
  };
}

/** Safe to drop into a <script type="application/ld+json">: escapes "<" so it cannot close the tag. */
export function ldJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
