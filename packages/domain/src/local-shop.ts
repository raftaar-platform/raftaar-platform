// T-568: local shop listings — the same checks the database makes, so the phone form can explain
// a problem before saving. Photo first and minimal: title (any language), price and 1–3 photos.

export type ShopListingProblem = "title" | "price" | "photos" | "description";

export const SHOP_PHOTOS_MAX = 3;

const URDU = /[\u0600-\u06FF]/;

/** True when the text has Urdu (Arabic-script) letters; the database stores it as the Urdu title. */
export const isUrduText = (s: string): boolean => URDU.test(s);

/**
 * A price typed on a phone ("1,250", "Rs 1250", "۱۲۵۰", "1250.50") as minor units (paisa),
 * or null when it is not a usable price (Rs 1 to Rs 500,000).
 */
export function parsePriceMinor(input: string): number | null {
  const western = input.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const cleaned = western.replace(/rs\.?|روپے|,|\s/gi, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return null;
  const minor = Math.round(Number(cleaned) * 100);
  return minor >= 100 && minor <= 50_000_000 ? minor : null;
}

/** First problem with a shop product, or null when it can be saved. */
export function shopListingProblem(x: {
  title: string;
  priceMinor: number | null;
  photoCount: number;
  details?: string | null;
}): ShopListingProblem | null {
  const t = x.title.trim().length;
  if (t < 3 || t > 120) return "title";
  if (x.priceMinor === null || x.priceMinor < 100 || x.priceMinor > 50_000_000) return "price";
  if (x.photoCount < 1 || x.photoCount > SHOP_PHOTOS_MAX) return "photos";
  if ((x.details ?? "").trim().length > 2000) return "description";
  return null;
}

/** A shop's shareable text for WhatsApp: name and link, Urdu or English. */
export function shopShareText(lang: "ur" | "en", shopName: string, url: string): string {
  return lang === "ur"
    ? `${shopName} اب Raftaar مارکیٹ پر ہے۔ ہماری دکان اور سامان دیکھیں: ${url}`
    : `${shopName} is now on the Raftaar marketplace. See our shop and products: ${url}`;
}
