// T-562: marketplace cart and checkout text, Urdu first.
import type { Lang } from "./browse-text";

export const CART_KEY = "rx-market-cart";

export type CheckoutError =
  | "LINES"
  | "NOT_AVAILABLE"
  | "ONE_SHOP"
  | "TOO_HEAVY"
  | "CITY"
  | "NO_RATE"
  | "KEY"
  | "RATE_LIMITED"
  | "NAME"
  | "PHONE"
  | "ADDRESS"
  | "NOT_ENOUGH_STOCK"
  | "COD_OVER_LIMIT"
  | "UNAVAILABLE";

export const CART_TEXT: Record<
  Lang,
  {
    add: string;
    qty: string;
    less: string;
    more: string;
    added: string;
    viewCart: string;
    otherShop: string;
    replace: string;
    full: string;
    tooMany: string;
    cart: string;
    cartLead: string;
    empty: string;
    browse: string;
    remove: string;
    city: string;
    pickCity: string;
    items: string;
    deliveryFee: string;
    payOnDelivery: string;
    sameCity: string;
    otherCity: string;
    details: string;
    name: string;
    phone: string;
    phoneHint: string;
    address: string;
    addressHint: string;
    place: string;
    placing: string;
    cod: string;
    done: string;
    doneLead: (ref: string) => string;
    track: string;
    keepRef: string;
    quoteWait: string;
    errors: Record<CheckoutError, string>;
  }
> = {
  ur: {
    add: "ٹوکری میں ڈالیں",
    qty: "تعداد",
    less: "ایک کم",
    more: "ایک زیادہ",
    added: "ٹوکری میں ڈال دیا۔",
    viewCart: "ٹوکری دیکھیں اور آرڈر کریں",
    otherShop:
      "آپ کی ٹوکری میں دوسری دکان کی چیزیں ہیں۔ ایک آرڈر میں ایک ہی دکان کی چیزیں آتی ہیں۔",
    replace: "ٹوکری خالی کر کے یہ ڈالیں",
    full: "ٹوکری بھر گئی (زیادہ سے زیادہ 10 چیزیں)۔",
    tooMany: "ایک چیز زیادہ سے زیادہ 20 لے سکتے ہیں۔",
    cart: "آپ کی ٹوکری",
    cartLead: "پیسے ڈیلیوری پر دیں۔ ایک آرڈر = ایک دکان = ایک پارسل۔",
    empty: "ٹوکری خالی ہے۔",
    browse: "مارکیٹ دیکھیں",
    remove: "ہٹائیں",
    city: "ڈیلیوری کا شہر",
    pickCity: "شہر چنیں",
    items: "چیزیں",
    deliveryFee: "ڈیلیوری فیس",
    payOnDelivery: "ڈیلیوری پر ادا کریں",
    sameCity: "اسی شہر سے",
    otherCity: "دوسرے شہر سے",
    details: "آپ کی معلومات",
    name: "آپ کا نام",
    phone: "موبائل نمبر",
    phoneHint: "مثلاً 0300 1234567۔ رائیڈر اسی نمبر پر کال کرے گا۔",
    address: "پورا پتہ",
    addressHint: "مکان نمبر، گلی، علاقہ اور کوئی نشانی",
    place: "آرڈر کریں (کیش آن ڈیلیوری)",
    placing: "آرڈر ہو رہا ہے…",
    cod: "کیش آن ڈیلیوری",
    done: "آرڈر ہو گیا",
    doneLead: (ref) => `آپ کا آرڈر نمبر ${ref} ہے۔ رائیڈر آنے پر پیسے دیں۔`,
    track: "پارسل ٹریک کریں",
    keepRef: "یہ نمبر سنبھال کر رکھیں، کسی مسئلے میں کام آئے گا۔",
    quoteWait: "فیس دیکھی جا رہی ہے…",
    errors: {
      LINES: "ٹوکری میں کچھ غلط ہے۔ چیزیں دوبارہ ڈالیں۔",
      NOT_AVAILABLE: "ٹوکری کی کوئی چیز اب دستیاب نہیں۔ اسے ہٹا کر دوبارہ کوشش کریں۔",
      ONE_SHOP: "ایک آرڈر میں ایک ہی دکان کی چیزیں آ سکتی ہیں۔",
      TOO_HEAVY: "آرڈر بہت بھاری ہے (100 کلو سے زیادہ)۔ تعداد کم کریں۔",
      CITY: "یہ شہر چنیں جہاں ہم ڈیلیور کرتے ہیں۔",
      NO_RATE: "اس شہر کے لیے ابھی ڈیلیوری ریٹ نہیں۔ دوسرا شہر چنیں۔",
      KEY: "صفحہ دوبارہ کھولیں اور پھر کوشش کریں۔",
      RATE_LIMITED: "بہت زیادہ کوشش ہو گئی۔ چند منٹ بعد دوبارہ کریں۔",
      NAME: "اپنا نام لکھیں (کم از کم 2 حروف)۔",
      PHONE: "پاکستانی موبائل نمبر لکھیں، جیسے 0300 1234567۔",
      ADDRESS: "پورا پتہ لکھیں (کم از کم 8 حروف)۔",
      NOT_ENOUGH_STOCK: "اتنا اسٹاک نہیں رہا۔ تعداد کم کریں۔",
      COD_OVER_LIMIT: "یہ رقم اس دکان کی کیش آن ڈیلیوری حد سے زیادہ ہے۔ تعداد کم کریں۔",
      UNAVAILABLE: "ابھی آرڈر نہیں ہو سکا۔ تھوڑی دیر بعد کوشش کریں۔",
    },
  },
  en: {
    add: "Add to cart",
    qty: "Quantity",
    less: "One less",
    more: "One more",
    added: "Added to your cart.",
    viewCart: "View cart and order",
    otherShop: "Your cart has items from another shop. One order holds items from one shop only.",
    replace: "Empty the cart and add this",
    full: "Your cart is full (10 items at most).",
    tooMany: "You can order up to 20 of one item.",
    cart: "Your cart",
    cartLead: "Pay cash on delivery. One order = one shop = one parcel.",
    empty: "Your cart is empty.",
    browse: "Browse the marketplace",
    remove: "Remove",
    city: "Delivery city",
    pickCity: "Choose a city",
    items: "Items",
    deliveryFee: "Delivery fee",
    payOnDelivery: "Pay on delivery",
    sameCity: "From your city",
    otherCity: "From another city",
    details: "Your details",
    name: "Your name",
    phone: "Mobile number",
    phoneHint: "For example 0300 1234567. The rider will call this number.",
    address: "Full address",
    addressHint: "House number, street, area and a landmark",
    place: "Place order (cash on delivery)",
    placing: "Placing your order…",
    cod: "Cash on delivery",
    done: "Order placed",
    doneLead: (ref) => `Your order number is ${ref}. Pay the rider when it arrives.`,
    track: "Track the parcel",
    keepRef: "Keep this number; you will need it if anything goes wrong.",
    quoteWait: "Checking the delivery fee…",
    errors: {
      LINES: "Something is wrong with the cart. Please add the items again.",
      NOT_AVAILABLE: "An item in your cart is no longer available. Remove it and try again.",
      ONE_SHOP: "One order can hold items from one shop only.",
      TOO_HEAVY: "This order is too heavy (over 100 kg). Lower the quantity.",
      CITY: "Choose a city we deliver to.",
      NO_RATE: "No delivery rate for this city yet. Choose another city.",
      KEY: "Reload the page and try again.",
      RATE_LIMITED: "Too many tries. Please wait a few minutes.",
      NAME: "Enter your name (at least 2 letters).",
      PHONE: "Enter a Pakistani mobile number, like 0300 1234567.",
      ADDRESS: "Enter your full address (at least 8 characters).",
      NOT_ENOUGH_STOCK: "Not enough stock left. Lower the quantity.",
      COD_OVER_LIMIT: "This total is above the shop's cash-on-delivery limit. Lower the quantity.",
      UNAVAILABLE: "We could not place the order right now. Please try again shortly.",
    },
  },
};

const KNOWN = new Set<string>(Object.keys(CART_TEXT.en.errors));
export const checkoutError = (code: unknown): CheckoutError =>
  typeof code === "string" && KNOWN.has(code) ? (code as CheckoutError) : "UNAVAILABLE";
