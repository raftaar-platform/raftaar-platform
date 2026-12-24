/**
 * WhatsApp click-to-chat links (T-542). Pure: no I/O.
 * Pakistani mobile numbers become 92XXXXXXXXXX (wa.me wants digits only, no "+" or leading 0).
 */

/** 92 followed by a 10-digit mobile number starting with 3, or null if the number is not a PK mobile. */
export function pkWhatsAppNumber(phone: string): string | null {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("0092")) d = d.slice(2);
  if (d.startsWith("92")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return /^3\d{9}$/.test(d) ? `92${d}` : null;
}

/** Short "on the way" message from the rider to the buyer, in Urdu or English. */
export function riderOnTheWayText(
  lang: "ur" | "en",
  awb: string,
  riderName?: string | undefined,
): string {
  const name = riderName?.trim();
  if (lang === "ur") {
    const who = name
      ? `میں ${name}، Raftaar Express کا رائیڈر ہوں۔`
      : "میں Raftaar Express کا رائیڈر ہوں۔";
    return `السلام علیکم! ${who} آپ کا پارسل ${awb} لے کر آ رہا ہوں۔ براہ کرم فون پاس رکھیں۔`;
  }
  const who = name
    ? `This is ${name}, your Raftaar Express rider.`
    : "This is your Raftaar Express rider.";
  return `Assalam o Alaikum! ${who} I am on the way with your parcel ${awb}. Please keep your phone close.`;
}

/** wa.me link with prefilled text, or null when the number is not a Pakistani mobile. */
export function whatsAppLink(phone: string, text: string): string | null {
  const n = pkWhatsAppNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}
