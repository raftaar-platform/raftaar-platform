/**
 * Address check at booking (T-533). Pure.
 * Incomplete addresses are a main reason parcels come back (RTO reason BAD_ADDRESS). Before a
 * parcel is booked we point out what a rider will need: a house or shop number, a street,
 * block or sector, and a landmark or area. It never blocks a booking; it only asks.
 *
 * Works for English, Roman Urdu and Urdu script, as sellers write all three.
 */
export type AddressGap = "number" | "street" | "landmark";

const NUMBER = /\d|[۰-۹]/;
const STREET =
  /\b(street|st|road|rd|lane|gali|galli|mohalla|muhalla|block|sector|phase|town|colony|society|scheme|chak|bazar|bazaar|market|avenue|ave|plot|sec|ward)\b|گلی|روڈ|سڑک|محلہ|بلاک|سیکٹر|فیز|ٹاؤن|کالونی|سوسائٹی|سکیم|چک|بازار|مارکیٹ|پلاٹ|وارڈ/i;
const LANDMARK =
  /\b(near|opposite|opp|behind|beside|next to|front of|nazd|nazdeek|samne|peeche|chowk|masjid|mosque|school|hospital|plaza|stop|adda|stadium|park|bank|petrol|pump|tower)\b|نزد|نزدیک|سامنے|پیچھے|بالمقابل|ساتھ|چوک|مسجد|اسکول|سکول|ہسپتال|پلازہ|اسٹاپ|سٹاپ|اڈا|پارک|بینک|پمپ/i;

/** What is missing from an address a rider must find. Empty list = looks complete. */
export function addressGaps(address: string): AddressGap[] {
  const a = address.trim();
  if (a.length < 10) return ["number", "street", "landmark"];
  const gaps: AddressGap[] = [];
  if (!NUMBER.test(a)) gaps.push("number");
  if (!STREET.test(a)) gaps.push("street");
  if (!LANDMARK.test(a)) gaps.push("landmark");
  return gaps;
}

/** Urdu spellings of city names sellers write in addresses (T-549). Keyed by English name. */
const CITY_URDU: Readonly<Record<string, readonly string[]>> = {
  islamabad: ["اسلام آباد"],
  rawalpindi: ["راولپنڈی", "پنڈی"],
  lahore: ["لاہور"],
  karachi: ["کراچی"],
  "rahim yar khan": ["رحیم یار خان"],
  sadiqabad: ["صادق آباد"],
  taxila: ["ٹیکسلا"],
  multan: ["ملتان"],
  faisalabad: ["فیصل آباد"],
  peshawar: ["پشاور"],
  quetta: ["کوئٹہ"],
  bahawalpur: ["بہاولپور"],
  khanpur: ["خان پور", "خانپور"],
  liaquatpur: ["لیاقت پور"],
  gujranwala: ["گوجرانوالہ"],
  sialkot: ["سیالکوٹ"],
  hyderabad: ["حیدرآباد", "حیدر آباد"],
  sukkur: ["سکھر"],
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z\u0600-\u06ff]+/g, "");

/**
 * The city named in an address (T-549), for pre-picking the city box. Returns a city id only
 * when exactly one known city appears (English, joined-up English like "Rahimyarkhan", or Urdu);
 * otherwise null, so a doubtful address never picks a city.
 */
export function cityInAddress(
  address: string,
  cities: readonly { readonly id: string; readonly name: string }[],
): string | null {
  const a = squash(address);
  if (a.length < 3) return null;
  const hits = new Set<string>();
  for (const c of cities) {
    const key = c.name.trim().toLowerCase();
    const names = [c.name, ...(CITY_URDU[key] ?? [])].map(squash).filter((n) => n.length >= 3);
    if (names.some((n) => a.includes(n))) hits.add(c.id);
  }
  const [only] = hits;
  return hits.size === 1 && only !== undefined ? only : null;
}
