/** On-demand local delivery (T-148, FL-29): location parsing, job parsing and EN/UR text. */
export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

/**
 * Reads a location from what a shop pastes: "33.7,73.05", a Google Maps link with @lat,lng or
 * q=lat,lng / query=lat,lng, or a WhatsApp location link. Returns null when it cannot.
 */
export function parseLocation(text: string): LatLng | null {
  const s = decodeURIComponent(text.trim());
  const pats = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/,
  ];
  for (const p of pats) {
    const m = p.exec(s);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

export interface LocalOffer {
  readonly id: string;
  readonly jobId: string;
  readonly expiresAt: string;
  readonly distanceM: number;
  readonly ref: string;
  readonly pickup: string;
  readonly drop: string;
  readonly earningMinor: number;
  readonly tripM: number;
}

export interface LocalJob {
  readonly id: string;
  readonly ref: string;
  readonly status: string;
  readonly pickup: string;
  readonly pickupLat: number;
  readonly pickupLng: number;
  readonly drop: string;
  readonly dropLat: number;
  readonly dropLng: number;
  readonly receiver: string;
  readonly phone: string;
  readonly earningMinor: number;
  readonly feeMinor: number;
  readonly taxMinor: number;
  readonly createdAt: string;
}

type Row = Record<string, unknown>;
export function parseLocalJob(r: Row): LocalJob {
  return {
    id: String(r.id),
    ref: String(r.ref ?? ""),
    status: String(r.status ?? ""),
    pickup: String(r.pickup_address ?? ""),
    pickupLat: Number(r.pickup_lat),
    pickupLng: Number(r.pickup_lng),
    drop: String(r.drop_address ?? ""),
    dropLat: Number(r.drop_lat),
    dropLng: Number(r.drop_lng),
    receiver: String(r.receiver_name ?? ""),
    phone: String(r.receiver_phone ?? ""),
    earningMinor: Number(r.rider_earning_minor) || 0,
    feeMinor: Number(r.fee_minor) || 0,
    taxMinor: Number(r.tax_minor) || 0,
    createdAt: String(r.created_at ?? ""),
  };
}

export const mapsLink = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

export const LOCAL_TEXT = {
  en: {
    title: "Rider now (same city)",
    intro:
      "A rider comes to your shop and takes the parcel straight to your buyer. Rs 150 for the first 3 km, then Rs 30 per km, up to 15 km (plus tax). Paid from your next payout. No cash on delivery yet: the buyer pays you.",
    shopAddress: "Shop address",
    shopLocation: "Shop location",
    useMine: "Use my location",
    buyerAddress: "Buyer address",
    buyerLocation: "Buyer location (paste the buyer's WhatsApp / Google Maps location link)",
    receiver: "Buyer name",
    phone: "Buyer phone (+92…)",
    weight: "Weight (grams)",
    quote: "See price",
    ask: "Find a rider now",
    price: (rs: string, km: string) => `Price ${rs} before tax for about ${km} km`,
    code: (c: string) =>
      `Give this code to your buyer: ${c}. The rider needs it to finish the delivery.`,
    jobs: "Your rider requests",
    cancel: "Cancel",
    status: {
      SEARCHING: "Looking for a rider",
      ASSIGNED: "Rider on the way to your shop",
      PICKED_UP: "On the way to the buyer",
      DELIVERED: "Delivered",
      CANCELLED: "Cancelled",
      EXPIRED: "No rider found",
    } as Record<string, string>,
    errors: {
      location: "Could not read a location. Paste a map link or numbers like 33.70,73.05.",
      TOO_FAR: "Too far: same-city delivery goes up to 15 km.",
      TOO_CLOSE: "Shop and buyer are at the same place.",
      ACTIVE_SELLER_ONLY: "Only approved sellers can ask for a rider.",
      CITY_NOT_SERVED: "We do not serve this city yet.",
      fields: "Fill in every field.",
      failed: "Could not send. Try again.",
    } as Record<string, string>,
  },
  ur: {
    title: "ابھی رائیڈر (اسی شہر میں)",
    intro:
      "رائیڈر آپ کی دکان سے پارسل لے کر سیدھا خریدار تک پہنچاتا ہے۔ پہلے 3 کلومیٹر Rs 150، پھر Rs 30 فی کلومیٹر، 15 کلومیٹر تک (ٹیکس الگ)۔ رقم آپ کی اگلی ادائیگی سے کٹے گی۔ ابھی کیش آن ڈیلیوری نہیں: خریدار آپ کو ادائیگی کرے۔",
    shopAddress: "دکان کا پتہ",
    shopLocation: "دکان کی لوکیشن",
    useMine: "میری لوکیشن لیں",
    buyerAddress: "خریدار کا پتہ",
    buyerLocation: "خریدار کی لوکیشن (خریدار کا واٹس ایپ / گوگل میپس لوکیشن لنک پیسٹ کریں)",
    receiver: "خریدار کا نام",
    phone: "خریدار کا فون (+92…)",
    weight: "وزن (گرام)",
    quote: "قیمت دیکھیں",
    ask: "ابھی رائیڈر بلائیں",
    price: (rs: string, km: string) => `قیمت ${rs} (ٹیکس کے بغیر)، تقریباً ${km} کلومیٹر`,
    code: (c: string) =>
      `یہ کوڈ خریدار کو دیں: ${c}۔ ڈیلیوری مکمل کرنے کے لیے رائیڈر کو اس کی ضرورت ہوگی۔`,
    jobs: "آپ کی رائیڈر درخواستیں",
    cancel: "منسوخ کریں",
    status: {
      SEARCHING: "رائیڈر تلاش ہو رہا ہے",
      ASSIGNED: "رائیڈر دکان کی طرف آ رہا ہے",
      PICKED_UP: "خریدار کی طرف روانہ",
      DELIVERED: "پہنچا دیا گیا",
      CANCELLED: "منسوخ",
      EXPIRED: "کوئی رائیڈر نہیں ملا",
    } as Record<string, string>,
    errors: {
      location: "لوکیشن نہیں پڑھی جا سکی۔ میپ کا لنک یا 33.70,73.05 جیسے نمبر پیسٹ کریں۔",
      TOO_FAR: "بہت دور: شہر کے اندر ڈیلیوری 15 کلومیٹر تک ہے۔",
      TOO_CLOSE: "دکان اور خریدار ایک ہی جگہ پر ہیں۔",
      ACTIVE_SELLER_ONLY: "صرف منظور شدہ سیلر رائیڈر بلا سکتے ہیں۔",
      CITY_NOT_SERVED: "ہم ابھی اس شہر میں سروس نہیں دیتے۔",
      fields: "تمام خانے پُر کریں۔",
      failed: "نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔",
    } as Record<string, string>,
  },
} as const;

export const RIDER_LOCAL_TEXT = {
  en: {
    title: "Shop deliveries now",
    offers: "New job",
    accept: "Accept",
    decline: "Decline",
    earn: (rs: string) => `You earn ${rs}`,
    from: "From",
    to: "To",
    current: "Your job",
    pickedUp: "I have the parcel",
    deliver: "Delivered",
    code: "Code from the buyer",
    none: "No jobs right now. Stay online to get offers.",
    results: {
      ok: "Done.",
      taken: "Another rider took it.",
      expired: "The offer expired.",
      busy: "Finish your current job first.",
      wrong_code: "Wrong code.",
      too_far_from_drop: "You must be at the buyer's address.",
      location: "Turn on location.",
      not_picked_up: "Pick up the parcel first.",
      failed: "Could not save. Try again.",
    } as Record<string, string>,
  },
  ur: {
    title: "دکانوں کی فوری ڈیلیوری",
    offers: "نیا کام",
    accept: "قبول کریں",
    decline: "انکار",
    earn: (rs: string) => `آپ کی کمائی ${rs}`,
    from: "سے",
    to: "تک",
    current: "آپ کا کام",
    pickedUp: "پارسل مل گیا",
    deliver: "پہنچا دیا",
    code: "خریدار سے کوڈ",
    none: "ابھی کوئی کام نہیں۔ کام کی پیشکش کے لیے آن لائن رہیں۔",
    results: {
      ok: "ہو گیا۔",
      taken: "کسی اور رائیڈر نے لے لیا۔",
      expired: "پیشکش کا وقت ختم ہو گیا۔",
      busy: "پہلے موجودہ کام مکمل کریں۔",
      wrong_code: "کوڈ غلط ہے۔",
      too_far_from_drop: "آپ کو خریدار کے پتے پر ہونا چاہیے۔",
      location: "لوکیشن آن کریں۔",
      not_picked_up: "پہلے پارسل اٹھائیں۔",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    } as Record<string, string>,
  },
} as const;
