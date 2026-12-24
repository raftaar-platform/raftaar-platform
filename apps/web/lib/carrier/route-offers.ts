// T-300 slice 2: texts and helpers for community carrier route offers (hub + carrier screens).

export type OfferError =
  | "bags_none"
  | "bags_too_many"
  | "bags_bad"
  | "bags_duplicate"
  | "bag_used"
  | "date"
  | "weight"
  | "destination"
  | "taken"
  | "expired"
  | "not_route"
  | "too_many_trips"
  | "status"
  | "not_allowed"
  | "failed";

/** Map a database error message to a screen error. */
export function offerErrorFrom(message: string | null | undefined): OfferError {
  const m = message ?? "";
  if (m.includes("BAG_USED")) return "bag_used";
  if (m.includes("BAD_BAGS")) return "bags_bad";
  if (m.includes("BAD_DATE")) return "date";
  if (m.includes("BAD_WEIGHT")) return "weight";
  if (m.includes("BAD_DESTINATION")) return "destination";
  if (m.includes("TAKEN")) return "taken";
  if (m.includes("EXPIRED")) return "expired";
  if (m.includes("NOT_YOUR_ROUTE")) return "not_route";
  if (m.includes("TOO_MANY_TRIPS")) return "too_many_trips";
  if (m.includes("WRONG_STATUS")) return "status";
  if (m.includes("ONLY")) return "not_allowed";
  return "failed";
}

export interface HubOffer {
  readonly id: string;
  readonly code: string;
  readonly status: string;
  readonly travel_date: string;
  readonly max_weight_kg: number;
  readonly outgoing: boolean;
  readonly origin_code: string;
  readonly destination_code: string;
  readonly carrier_name: string | null;
  readonly carrier_phone: string | null;
  readonly all_bags_received: boolean | null;
  readonly bags: readonly string[] | null;
}

export interface CarrierOffer {
  readonly id: string;
  readonly code: string;
  readonly status?: string;
  readonly travel_date: string;
  readonly max_weight_kg: number;
  readonly origin_code: string;
  readonly origin_city: string;
  readonly destination_code: string;
  readonly destination_city: string;
  readonly origin_address?: string | null;
  readonly destination_address?: string | null;
  readonly bag_count?: number;
  readonly on_my_day?: boolean;
  readonly bags?: readonly string[] | null;
}

const ur = {
  hubTitle: "کمیونٹی کیریئر: روٹ آفرز",
  hubIntro:
    "سیل شدہ ٹیمپر بیگ کسی منظور شدہ مسافر کے ذریعے دوسرے ہب بھیجیں۔ ہر بیگ کا نمبر لکھیں یا اسکین کریں۔",
  back: "← ہب",
  newOffer: "نئی آفر",
  to: "کس ہب تک",
  date: "سفر کی تاریخ",
  maxKg: "زیادہ سے زیادہ وزن (کلو)",
  bags: "بیگ نمبر (ہر لائن میں ایک)",
  bagsHint: "1 سے 10 بیگ۔ ہر نمبر صرف ایک بار استعمال ہوتا ہے۔",
  post: "آفر لگائیں",
  outgoing: "یہاں سے جانے والی",
  incoming: "یہاں آنے والی",
  none: "کوئی آفر نہیں",
  carrier: "مسافر",
  waiting: "مسافر کا انتظار",
  handover: "بیگ حوالے کریں",
  handoverHint: "سارے بیگ اسکین کریں۔ کوئی بیگ کم یا زیادہ ہو تو کچھ حوالے نہیں ہوگا۔",
  receive: "بیگ وصول کریں",
  receiveHint: "جو بیگ پہنچے وہ اسکین کریں۔ کم یا زائد بیگ پر واقعہ (incident) خود بن جائے گا۔",
  cancel: "آفر منسوخ کریں",
  posted: "آفر لگ گئی",
  handedOver: "بیگ مسافر کے حوالے ہو گئے",
  received: "سارے بیگ وصول ہو گئے",
  receivedProblem: "بیگ کم یا زائد ہیں۔ واقعہ درج ہو گیا",
  cancelled: "آفر منسوخ ہو گئی",
  missing: "کم",
  extra: "زائد",
  status: {
    OPEN: "کھلی",
    ACCEPTED: "مسافر نے لے لی",
    HANDED_OVER: "راستے میں",
    RECEIVED: "وصول",
    CANCELLED: "منسوخ",
  } as Record<string, string>,
  carrierTitle: "میرے سفر کی آفرز",
  carrierIntro:
    "آپ کے راستے کی آفرز۔ ایک آفر لیں، ہب سے سیل شدہ بیگ لیں اور دوسرے ہب پر دے دیں۔ آپ کسی خریدار سے نہیں ملتے اور COD نہیں لیتے۔",
  notCarrier: "یہ صفحہ منظور شدہ کمیونٹی کیریئرز کے لیے ہے۔",
  apply: "درخواست دیں یا اپنی درخواست دیکھیں",
  open: "کھلی آفرز",
  mine: "میرے سفر",
  accept: "یہ سفر لیں",
  accepted: "سفر آپ کا ہو گیا۔ مقررہ دن ہب جائیں",
  myDay: "آپ کے سفر کا دن",
  notMyDay: "آپ کے عام دن سے مختلف",
  bagCount: "بیگ",
  pickFrom: "یہاں سے لیں",
  dropAt: "یہاں دیں",
  payLater: "ادائیگی کا طریقہ جلد آئے گا؛ ابھی یہ آزمائشی سفر ہیں۔",
  errors: {
    bags_none: "کم از کم ایک بیگ نمبر لکھیں",
    bags_too_many: "زیادہ سے زیادہ 10 بیگ",
    bags_bad: "بیگ نمبر میں 4 سے 30 حروف یا ہندسے ہوں",
    bags_duplicate: "ایک ہی بیگ نمبر دو بار",
    bag_used: "یہ بیگ نمبر پہلے استعمال ہو چکا",
    date: "آج سے 14 دن کے اندر کی تاریخ چنیں",
    weight: "وزن 0.1 سے 25 کلو تک",
    destination: "دوسرا ہب چنیں",
    taken: "یہ آفر کوئی اور لے چکا",
    expired: "اس آفر کی تاریخ گزر گئی",
    not_route: "یہ آپ کا راستہ نہیں",
    too_many_trips: "ایک وقت میں زیادہ سے زیادہ 2 سفر",
    status: "یہ کام اس مرحلے پر نہیں ہو سکتا",
    not_allowed: "آپ کو اجازت نہیں",
    failed: "کچھ غلط ہو گیا، دوبارہ کوشش کریں",
  } as Record<OfferError, string>,
};

const en: typeof ur = {
  hubTitle: "Community carrier: route offers",
  hubIntro:
    "Send sealed tamper bags to another hub with an approved traveller. Type or scan every bag number.",
  back: "← Hub",
  newOffer: "New offer",
  to: "To hub",
  date: "Travel date",
  maxKg: "Max weight (kg)",
  bags: "Bag numbers (one per line)",
  bagsHint: "1 to 10 bags. Each number can be used once.",
  post: "Post offer",
  outgoing: "Leaving here",
  incoming: "Coming here",
  none: "No offers",
  carrier: "Carrier",
  waiting: "Waiting for a carrier",
  handover: "Hand over bags",
  handoverHint: "Scan every bag. If one is missing or extra, nothing is handed over.",
  receive: "Receive bags",
  receiveHint: "Scan the bags that arrived. Missing or extra bags open an incident automatically.",
  cancel: "Cancel offer",
  posted: "Offer posted",
  handedOver: "Bags handed to the carrier",
  received: "All bags received",
  receivedProblem: "Bags missing or extra. Incident opened",
  cancelled: "Offer cancelled",
  missing: "Missing",
  extra: "Extra",
  status: {
    OPEN: "Open",
    ACCEPTED: "Taken by carrier",
    HANDED_OVER: "On the way",
    RECEIVED: "Received",
    CANCELLED: "Cancelled",
  },
  carrierTitle: "Trips on my route",
  carrierIntro:
    "Offers on your route. Take one, collect the sealed bags at the hub and hand them in at the other hub. You never meet buyers or collect COD.",
  notCarrier: "This page is for approved community carriers.",
  apply: "Apply or see your application",
  open: "Open offers",
  mine: "My trips",
  accept: "Take this trip",
  accepted: "The trip is yours. Go to the hub on the day",
  myDay: "On your travel day",
  notMyDay: "Not one of your usual days",
  bagCount: "bags",
  pickFrom: "Collect from",
  dropAt: "Hand in at",
  payLater: "Payment comes later; these are trial trips for now.",
  errors: {
    bags_none: "Enter at least one bag number",
    bags_too_many: "At most 10 bags",
    bags_bad: "Bag numbers are 4 to 30 letters or digits",
    bags_duplicate: "The same bag number twice",
    bag_used: "This bag number was used before",
    date: "Pick a date within 14 days from today",
    weight: "Weight 0.1 to 25 kg",
    destination: "Pick another hub",
    taken: "Someone else took this offer",
    expired: "This offer's date has passed",
    not_route: "This is not your route",
    too_many_trips: "At most 2 trips at a time",
    status: "Not possible at this step",
    not_allowed: "Not allowed",
    failed: "Something went wrong, try again",
  },
};

export const OFFER_TEXT = { ur, en } as const;
