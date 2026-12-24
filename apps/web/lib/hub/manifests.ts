/** Bus manifest screen (T-132): pure helpers; the database checks everything again. */

export type ManifestError =
  | "not_staff"
  | "not_found"
  | "corridor"
  | "not_sealed"
  | "wrong_corridor"
  | "already_on"
  | "locked"
  | "empty"
  | "vehicle"
  | "phone"
  | "confirmed"
  | "failed";

export function manifestError(message: string | null | undefined): ManifestError {
  const m = message ?? "";
  if (m.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (m.includes("CORRIDOR_NOT_FOUND")) return "corridor";
  if (m.includes("CRATE_NOT_SEALED")) return "not_sealed";
  if (m.includes("CRATE_WRONG_CORRIDOR")) return "wrong_corridor";
  if (m.includes("manifest_crates_crate_key") || m.includes("duplicate key")) return "already_on";
  if (m.includes("MANIFEST_LOCKED") || m.includes("MANIFEST_ALREADY_LOCKED")) return "locked";
  if (m.includes("MANIFEST_EMPTY")) return "empty";
  if (m.includes("HANDOVER_ALREADY_CONFIRMED")) return "confirmed";
  if (m.includes("NOT_FOUND")) return "not_found";
  return "failed";
}

/** Vehicle numbers as stored: upper case, single spaces, 3–20 characters. */
export function normalVehicle(raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, " ");
  return v.length >= 3 && v.length <= 20 ? v : null;
}

/** Pakistani driver phone to +92 form; empty stays null (optional). Returns false when invalid. */
export function driverPhone(raw: string): string | null | false {
  const d = raw.replace(/[\s-]/g, "");
  if (d === "") return null;
  if (/^03\d{9}$/.test(d)) return `+92${d.slice(1)}`;
  if (/^\+923\d{9}$/.test(d)) return d;
  if (/^923\d{9}$/.test(d)) return `+${d}`;
  return false;
}

export const MANIFEST_TEXT = {
  en: {
    title: "Bus manifests",
    back: "Back to hub",
    noCorridor: "No bus routes start at this hub yet. An admin adds them.",
    newManifest: "New manifest",
    route: "Route",
    vehicle: "Bus / vehicle number",
    driver: "Driver name",
    phone: "Driver phone",
    create: "Create manifest",
    drafts: "Loading now",
    noDrafts: "No manifest is being loaded.",
    crates: (n: number) => `${n} crates`,
    addCrate: "Add sealed crate",
    noSealed: "No sealed crates for this route. Seal a crate first.",
    add: "Add",
    lock: "Bus has left: lock manifest",
    lockWarn: "After locking, nothing can be added or removed, and every parcel goes in transit.",
    departed: "On the way",
    noDeparted: "No buses on the way.",
    bilty: "Bilty number",
    biltyFind: "Find by bilty or manifest",
    biltySaved: "Bilty saved.",
    seal: "Seal",
    print: "Print for driver",
    ok: "Saved",
    link: "Conductor link",
    linkHint: "Send the link on WhatsApp. Tell the code in person only, never with the link.",
    code: "Code to tell the conductor",
    share: "Share link on WhatsApp",
    handedOver: (who: string) => `Handed over: confirmed by ${who}`,
    waiting: "Waiting for the conductor to confirm",
    errors: {
      not_staff: "You do not work at this hub",
      not_found: "Not found",
      corridor: "This route is not active",
      not_sealed: "Seal the crate first",
      wrong_corridor: "This crate goes to a different hub",
      already_on: "This crate is already on a manifest",
      locked: "This manifest is locked: the bus has left",
      empty: "Add at least one crate before locking",
      vehicle: "Vehicle number: 3–20 characters",
      phone: "Phone like 03001234567",
      confirmed: "The conductor has already confirmed",
      failed: "Could not save. Try again.",
    } as Record<ManifestError, string>,
  },
  ur: {
    title: "بس مینی فیسٹ",
    back: "ہب پر واپس",
    noCorridor: "اس ہب سے ابھی کوئی بس روٹ نہیں۔ ایڈمن روٹ شامل کرتا ہے۔",
    newManifest: "نیا مینی فیسٹ",
    route: "روٹ",
    vehicle: "بس / گاڑی نمبر",
    driver: "ڈرائیور کا نام",
    phone: "ڈرائیور کا فون",
    create: "مینی فیسٹ بنائیں",
    drafts: "ابھی لوڈ ہو رہے ہیں",
    noDrafts: "کوئی مینی فیسٹ لوڈ نہیں ہو رہا۔",
    crates: (n: number) => `${n} کریٹ`,
    addCrate: "سیل شدہ کریٹ شامل کریں",
    noSealed: "اس روٹ کا کوئی سیل شدہ کریٹ نہیں۔ پہلے کریٹ سیل کریں۔",
    add: "شامل کریں",
    lock: "بس روانہ: مینی فیسٹ لاک کریں",
    lockWarn: "لاک کے بعد کچھ شامل یا نکالا نہیں جا سکتا، اور ہر پارسل راستے میں شمار ہوگا۔",
    departed: "راستے میں",
    noDeparted: "کوئی بس راستے میں نہیں۔",
    bilty: "بلٹی نمبر",
    biltyFind: "بلٹی یا مینی فیسٹ سے تلاش",
    biltySaved: "بلٹی محفوظ ہو گئی۔",
    seal: "سیل",
    print: "ڈرائیور کے لیے پرنٹ",
    ok: "محفوظ ہو گیا",
    link: "کنڈکٹر لنک",
    linkHint: "لنک واٹس ایپ پر بھیجیں۔ کوڈ صرف زبانی بتائیں، لنک کے ساتھ کبھی نہیں۔",
    code: "کنڈکٹر کو بتانے والا کوڈ",
    share: "واٹس ایپ پر لنک بھیجیں",
    handedOver: (who: string) => `حوالگی مکمل: ${who} نے تصدیق کی`,
    waiting: "کنڈکٹر کی تصدیق کا انتظار",
    errors: {
      not_staff: "آپ اس ہب پر کام نہیں کرتے",
      not_found: "نہیں ملا",
      corridor: "یہ روٹ فعال نہیں",
      not_sealed: "پہلے کریٹ سیل کریں",
      wrong_corridor: "یہ کریٹ کسی اور ہب کا ہے",
      already_on: "یہ کریٹ پہلے سے کسی مینی فیسٹ پر ہے",
      locked: "یہ مینی فیسٹ لاک ہے: بس روانہ ہو چکی",
      empty: "لاک سے پہلے کم از کم ایک کریٹ شامل کریں",
      vehicle: "گاڑی نمبر: 3 سے 20 حروف",
      phone: "فون اس طرح: 03001234567",
      confirmed: "کنڈکٹر پہلے ہی تصدیق کر چکا",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<ManifestError, string>,
  },
} as const;
