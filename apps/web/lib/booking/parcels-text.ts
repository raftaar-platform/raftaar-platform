/** Text for the seller parcel list and pickup requests (T-105), English and Urdu. */
import type { ParcelFilter, PickupError, Slot } from "./parcels-list";

interface Text {
  readonly title: string;
  readonly lead: string;
  readonly search: string;
  readonly searchBtn: string;
  readonly filters: Readonly<Record<ParcelFilter, string>>;
  readonly cols: {
    readonly awb: string;
    readonly buyer: string;
    readonly city: string;
    readonly cod: string;
    readonly status: string;
    readonly date: string;
  };
  readonly select: string;
  readonly selected: (n: number) => string;
  readonly inPickup: string;
  readonly empty: string;
  readonly emptyBook: string;
  readonly prev: string;
  readonly next: string;
  readonly labels: (n: number) => string;
  readonly askPickup: (n: number) => string;
  readonly pickupTitle: string;
  readonly day: string;
  readonly slot: string;
  readonly slots: Readonly<Record<Slot, string>>;
  readonly note: string;
  readonly notePh: string;
  readonly send: string;
  readonly sending: string;
  readonly cutoffHint: string;
  readonly pickups: string;
  readonly pickupCount: (n: number) => string;
  readonly pickupStatus: Readonly<Record<string, string>>;
  readonly cancel: string;
  readonly ok: (ref: string) => string;
  readonly cancelled: string;
  readonly errors: Readonly<Record<PickupError, string>>;
}

export const PARCELS_TEXT: Readonly<Record<"en" | "ur", Text>> = {
  en: {
    title: "Parcels",
    lead: "Every parcel you have booked. Tick the ones ready to go and ask us to collect them, or print their labels.",
    search: "Tracking number or buyer name",
    searchBtn: "Search",
    filters: {
      all: "All",
      ready: "Ready for pickup",
      moving: "On the way",
      delivered: "Delivered",
      returns: "Returns and issues",
    },
    cols: {
      awb: "Tracking number",
      buyer: "Buyer",
      city: "City",
      cod: "COD",
      status: "Status",
      date: "Booked",
    },
    select: "Select",
    selected: (n) => `${n} selected`,
    inPickup: "Pickup asked",
    empty: "No parcels here yet.",
    emptyBook: "Book a parcel",
    prev: "Newer",
    next: "Older",
    labels: (n) => `Print ${n} labels`,
    askPickup: (n) => `Ask for pickup (${n})`,
    pickupTitle: "When should we collect?",
    day: "Day",
    slot: "Time",
    slots: { morning: "Morning 9–12", afternoon: "Afternoon 12–4", evening: "Evening 4–7" },
    note: "Note for the rider (optional)",
    notePh: "e.g. Gate 2, call on arrival",
    send: "Send pickup request",
    sending: "Sending…",
    cutoffHint: "Same-day pickup can be asked until 12:00 noon.",
    pickups: "Pickup requests",
    pickupCount: (n) => (n === 1 ? "1 parcel" : `${n} parcels`),
    pickupStatus: {
      REQUESTED: "Asked",
      SCHEDULED: "Rider planned",
      COLLECTED: "Collected",
      CANCELLED: "Cancelled",
    },
    cancel: "Cancel",
    ok: (ref) => `Pickup ${ref} asked. We will confirm the rider before the time you chose.`,
    cancelled: "Pickup request cancelled.",
    errors: {
      no_address: "Add your pickup address in Settings first.",
      not_ready: "Some parcels can no longer be collected. Refresh and try again.",
      already: "Some parcels are already in a pickup request.",
      date: "Choose a day from the list.",
      cutoff: "Too late for today. Choose tomorrow or later.",
      not_approved: "Your account is still in review.",
      cancel: "This pickup is already planned. Call us to change it.",
      failed: "Could not save. Please try again.",
    },
  },
  ur: {
    title: "پارسل",
    lead: "آپ کے تمام بک شدہ پارسل۔ جو تیار ہیں انہیں منتخب کریں اور پک اپ کی درخواست دیں، یا ان کے لیبل پرنٹ کریں۔",
    search: "ٹریکنگ نمبر یا خریدار کا نام",
    searchBtn: "تلاش",
    filters: {
      all: "تمام",
      ready: "پک اپ کے لیے تیار",
      moving: "راستے میں",
      delivered: "پہنچ گئے",
      returns: "واپسی اور مسائل",
    },
    cols: {
      awb: "ٹریکنگ نمبر",
      buyer: "خریدار",
      city: "شہر",
      cod: "COD",
      status: "صورتحال",
      date: "بکنگ",
    },
    select: "منتخب کریں",
    selected: (n) => `${n} منتخب`,
    inPickup: "پک اپ کی درخواست",
    empty: "یہاں ابھی کوئی پارسل نہیں۔",
    emptyBook: "پارسل بک کریں",
    prev: "نئے",
    next: "پرانے",
    labels: (n) => `${n} لیبل پرنٹ کریں`,
    askPickup: (n) => `پک اپ کی درخواست (${n})`,
    pickupTitle: "ہم کب اٹھائیں؟",
    day: "دن",
    slot: "وقت",
    slots: { morning: "صبح 9 تا 12", afternoon: "دوپہر 12 تا 4", evening: "شام 4 تا 7" },
    note: "رائیڈر کے لیے نوٹ (اختیاری)",
    notePh: "مثلاً گیٹ نمبر 2، پہنچ کر کال کریں",
    send: "پک اپ کی درخواست بھیجیں",
    sending: "بھیجی جا رہی ہے…",
    cutoffHint: "اسی دن کے پک اپ کی درخواست دوپہر 12 بجے تک دی جا سکتی ہے۔",
    pickups: "پک اپ کی درخواستیں",
    pickupCount: (n) => `${n} پارسل`,
    pickupStatus: {
      REQUESTED: "درخواست دی گئی",
      SCHEDULED: "رائیڈر طے",
      COLLECTED: "اٹھا لیے گئے",
      CANCELLED: "منسوخ",
    },
    cancel: "منسوخ کریں",
    ok: (ref) =>
      `پک اپ ${ref} کی درخواست ہو گئی۔ آپ کے چنے ہوئے وقت سے پہلے رائیڈر کی تصدیق کریں گے۔`,
    cancelled: "پک اپ کی درخواست منسوخ ہو گئی۔",
    errors: {
      no_address: "پہلے سیٹنگز میں پک اپ کا پتا درج کریں۔",
      not_ready: "کچھ پارسل اب اٹھائے نہیں جا سکتے۔ صفحہ تازہ کر کے دوبارہ کوشش کریں۔",
      already: "کچھ پارسل پہلے سے پک اپ کی درخواست میں ہیں۔",
      date: "فہرست میں سے دن چنیں۔",
      cutoff: "آج کے لیے دیر ہو گئی۔ کل یا بعد کا دن چنیں۔",
      not_approved: "آپ کا اکاؤنٹ ابھی جانچ میں ہے۔",
      cancel: "اس پک اپ کا رائیڈر طے ہو چکا ہے۔ تبدیلی کے لیے ہمیں کال کریں۔",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    },
  },
};
