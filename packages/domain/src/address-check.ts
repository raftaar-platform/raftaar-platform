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
