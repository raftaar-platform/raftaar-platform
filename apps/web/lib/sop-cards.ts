/**
 * SOP cards and hands-on checks for pilot staff (T-200). Urdu first, English alongside.
 * Each card lists the screen, the steps in order, the rules that must never be broken,
 * and the hands-on check a trainer signs off on /admin/training.
 */
export type SopCardId =
  "hub_origin" | "hub_destination" | "counter" | "rider" | "hub_manager" | "finance";

export interface SopCard {
  readonly id: SopCardId;
  readonly title: { readonly ur: string; readonly en: string };
  readonly who: { readonly ur: string; readonly en: string };
  readonly screen: string;
  readonly steps: readonly { readonly ur: string; readonly en: string }[];
  readonly never: readonly { readonly ur: string; readonly en: string }[];
  readonly check: readonly { readonly ur: string; readonly en: string }[];
}

export const SOP_CARDS: readonly SopCard[] = [
  {
    id: "hub_origin",
    title: { ur: "ہب: سامان وصولی اور روانگی", en: "Hub: receive and dispatch" },
    who: { ur: "روانگی والے ہب کا اسٹاف", en: "Origin hub staff" },
    screen: "/hub",
    steps: [
      {
        ur: "ہر آنے والا پارسل اسکین کریں (کیمرہ بٹن یا ٹائپ)۔ اسکرین پر سبز نشان آئے تو آگے بڑھیں۔",
        en: "Scan every arriving parcel (camera button or type). Continue only on the green tick.",
      },
      {
        ur: "/hub/crates پر شہر کے حساب سے کریٹ بنائیں، پارسل اسکین کر کے ڈالیں۔",
        en: "On /hub/crates make a crate per destination and scan parcels into it.",
      },
      {
        ur: "کریٹ بند کر کے سیل لگائیں اور سیل نمبر بالکل ویسا ہی درج کریں جیسا سیل پر لکھا ہے۔",
        en: "Close the crate, fit the seal and enter the seal number exactly as printed.",
      },
      {
        ur: "/hub/manifests پر مینی فیسٹ بنائیں: گاڑی نمبر، ڈرائیور، کیریئر معاہدہ (فی ٹرپ ہو تو طے شدہ کرایہ)۔",
        en: "On /hub/manifests create the manifest: vehicle, driver, carrier contract (agreed fare if per trip).",
      },
      {
        ur: "کریٹ مینی فیسٹ میں اسکین کریں، پھر Lock دبائیں۔ Lock کے بعد کچھ نہیں بدلتا۔",
        en: "Scan crates onto the manifest, then Lock. Nothing can change after Lock.",
      },
      {
        ur: "بس کمپنی کا بلٹی نمبر درج کریں اور کنڈکٹر کو ہینڈ اوور لنک یا QR دیں۔",
        en: "Enter the bus company's bilty number and give the conductor the handover link or QR.",
      },
    ],
    never: [
      {
        ur: "بغیر اسکین کے کوئی پارسل کریٹ میں نہ ڈالیں۔",
        en: "Never put an unscanned parcel in a crate.",
      },
      {
        ur: "سیل ٹوٹا ہو یا نمبر نہ ملے تو کریٹ روانہ نہ کریں؛ نیا سیل لگائیں۔",
        en: "Never dispatch a crate with a broken or mismatched seal; fit a new one.",
      },
    ],
    check: [
      {
        ur: "10 پارسل اسکین کر کے ایک کریٹ بنایا اور سیل درج کی",
        en: "Scanned 10 parcels into a crate and recorded the seal",
      },
      {
        ur: "مینی فیسٹ بنا کر لاک کیا اور بلٹی درج کی",
        en: "Created and locked a manifest and entered the bilty",
      },
      {
        ur: "غلط شہر کا پارسل اسکین ہونے پر سسٹم کی وارننگ پہچانی",
        en: "Recognised the warning for a parcel to the wrong city",
      },
    ],
  },
  {
    id: "hub_destination",
    title: { ur: "ہب: بس سے وصولی، چھانٹی اور واپسی", en: "Hub: receive from bus, sort, returns" },
    who: { ur: "منزل والے ہب کا اسٹاف", en: "Destination hub staff" },
    screen: "/hub/manifests",
    steps: [
      {
        ur: "بس آنے پر ہر کریٹ کی سیل دیکھیں اور سیل نمبر درج کریں۔",
        en: "When the bus arrives, inspect each crate seal and enter the seal number.",
      },
      {
        ur: "کریٹ کھول کر ہر پارسل اسکین کریں۔ کم یا زائد پارسل سسٹم خود درج کرتا ہے۔",
        en: "Open the crate and scan every parcel. Missing or extra parcels are recorded automatically.",
      },
      {
        ur: "/hub پر علاقے کے حساب سے رائیڈر رن بنائیں (علاقے /hub/zones پر طے ہیں)؛ والٹ کی حد سے زیادہ COD نہ دیں۔",
        en: "On /hub build rider runs by area (areas are set on /hub/zones); do not exceed the rider's wallet room.",
      },
      {
        ur: "ناکام ڈیلیوری والے پارسل شام کو واپس اسکین کریں۔ واپسی (RTO) /hub/returns سے۔",
        en: "Scan failed-delivery parcels back in the evening. Returns (RTO) from /hub/returns.",
      },
      {
        ur: "کاؤنٹر سے وصولی والے خریدار کو /hub/collect پر کوڈ سے پارسل دیں۔",
        en: "Hand counter-collection parcels to the buyer on /hub/collect with their code.",
      },
    ],
    never: [
      {
        ur: "سیل کا مسئلہ ہو تو کریٹ کھولنے سے پہلے تصویر لیں اور منیجر کو بتائیں۔",
        en: "If a seal is wrong, photograph it before opening and tell the manager.",
      },
      { ur: "کوڈ کے بغیر کسی کو پارسل نہ دیں۔", en: "Never hand over a parcel without the code." },
    ],
    check: [
      { ur: "ایک کریٹ سیل اور گنتی کے ساتھ وصول کیا", en: "Received a crate with seal and count" },
      { ur: "ایک رائیڈر رن بنایا", en: "Built one rider run" },
      { ur: "کاؤنٹر وصولی کوڈ سے مکمل کی", en: "Completed a counter collection with the code" },
    ],
  },
  {
    id: "counter",
    title: { ur: "کاؤنٹر: بکنگ اور کیش ڈیسک", en: "Counter: booking and cash desk" },
    who: { ur: "آؤٹ لیٹ / کاؤنٹر ایجنٹ", en: "Outlet / counter agent" },
    screen: "/counter",
    steps: [
      {
        ur: "خریدار کا نام، فون، ای میل اور پتا درج کریں؛ وزن تول کر لکھیں۔ قیمت سسٹم بتاتا ہے۔",
        en: "Enter receiver name, phone, email and address; weigh and enter the weight. The system gives the price.",
      },
      {
        ur: "رقم وصول کریں، رسید پرنٹ یا شیئر کریں، لیبل پارسل پر لگائیں۔",
        en: "Take payment, print or share the receipt, stick the label on the parcel.",
      },
      {
        ur: "رائیڈر یا خریدار سے نقدی لیں تو /cash پر اسی وقت درج کریں۔",
        en: "When a rider or buyer hands you cash, record it on /cash at once.",
      },
      {
        ur: "بینک میں جمع کرائیں تو جمع کی پرچی کی تصویر /cash پر لگائیں۔",
        en: "When you bank cash, attach the deposit slip photo on /cash.",
      },
      {
        ur: "دن کے آخر میں /cash/report دیکھیں: گنی ہوئی نقدی اور سسٹم برابر ہوں۔",
        en: "At day end check /cash/report: counted cash must equal the system.",
      },
    ],
    never: [
      {
        ur: "رسید کے بغیر نقدی نہ لیں؛ گنتی میں فرق ہو تو خود پورا نہ کریں، منیجر کو بتائیں۔",
        en: "Never take cash without a receipt; never cover a shortage yourself, tell the manager.",
      },
    ],
    check: [
      { ur: "ایک واک اِن بکنگ کی اور لیبل لگایا", en: "Booked one walk-in parcel and labelled it" },
      {
        ur: "رائیڈر کی نقدی درج کی اور پرچی کی تصویر لگائی",
        en: "Recorded rider cash and attached a slip photo",
      },
      {
        ur: "دن کی رپورٹ پڑھ کر فرق صفر دکھایا",
        en: "Read the day report and showed zero difference",
      },
    ],
  },
  {
    id: "rider",
    title: { ur: "رائیڈر: پک اپ، ڈیلیوری اور نقدی", en: "Rider: pickup, delivery and cash" },
    who: { ur: "رائیڈر", en: "Rider" },
    screen: "/rider",
    steps: [
      {
        ur: "صبح اپنی رن کھولیں؛ پک اپ پر ہر پارسل اسکین کریں اور سیلر کے دستخط لیں۔",
        en: "Open your run in the morning; scan every parcel at pickup and take the seller's signature.",
      },
      {
        ur: "دروازے پر خریدار سے ای میل والا کوڈ لیں، پارسل کی تصویر لیں، پھر Delivered دبائیں۔",
        en: "At the door take the emailed code from the buyer, photograph the parcel, then press Delivered.",
      },
      {
        ur: "خریدار نہ ملے تو وجہ چن کر Attempt failed دبائیں؛ پارسل شام کو ہب واپس لائیں۔",
        en: "If the buyer is not reachable choose the reason and press Attempt failed; bring the parcel back in the evening.",
      },
      {
        ur: "نیٹ نہ ہو تو بھی کام جاری رکھیں؛ نیٹ آتے ہی ایپ خود بھیج دے گی۔",
        en: "Keep working without signal; the app sends everything when signal returns.",
      },
      {
        ur: "دن کے آخر میں ساری COD نقدی ہب پر جمع کرائیں اور رسید لیں۔",
        en: "At day end hand all COD cash in at the hub and get the receipt.",
      },
    ],
    never: [
      {
        ur: "کوڈ یا تصویر کے بغیر Delivered نہ دبائیں۔",
        en: "Never press Delivered without the code and photo.",
      },
      {
        ur: "نقدی گھر نہ لے جائیں؛ والٹ کی حد پوری ہو تو نئے COD پارسل نہیں ملیں گے۔",
        en: "Never take cash home; at the wallet limit you get no new COD parcels.",
      },
    ],
    check: [
      {
        ur: "کوڈ اور تصویر سے ایک ڈیلیوری مکمل کی",
        en: "Completed a delivery with code and photo",
      },
      {
        ur: "ایئرپلین موڈ میں ڈیلیوری کی اور نیٹ آنے پر وہ پہنچ گئی",
        en: "Delivered in airplane mode and it synced when signal returned",
      },
      { ur: "نقدی جمع کرا کے والٹ صفر دکھایا", en: "Handed in cash and showed the wallet at zero" },
    ],
  },
  {
    id: "hub_manager",
    title: { ur: "ہب منیجر: دن کا اختتام اور گنتی", en: "Hub manager: day close and counts" },
    who: { ur: "ہب منیجر", en: "Hub manager" },
    screen: "/hub/count",
    steps: [
      {
        ur: "تمام رائیڈر واپس آئیں اور نقدی جمع ہو جائے، پھر کیش کا دن بند کریں: گنی ہوئی رقم درج کریں۔",
        en: "When every rider is back and cash is in, close the cash day: enter the counted amount.",
      },
      {
        ur: "شام کو بغیر فہرست دیکھے گنتی (/hub/count) شروع کرائیں؛ ہر پارسل اسکین ہو۔",
        en: "Start the evening blind count (/hub/count); every parcel is scanned.",
      },
      {
        ur: "کم یا زائد پارسل ہوں تو وجہ کا نوٹ لکھ کر گنتی بند کریں۔",
        en: "If parcels are missing or extra, write the reason and close the count.",
      },
      {
        ur: "مسئلہ ہو تو /hub/incidents پر واقعہ درج کریں؛ سنگین ہو تو admins کو خود ای میل جاتی ہے۔",
        en: "Log problems on /hub/incidents; critical ones email the admins automatically.",
      },
    ],
    never: [
      {
        ur: "فرق چھپا کر دن بند نہ کریں؛ ہر فرق ریکارڈ میں جاتا ہے۔",
        en: "Never close a day hiding a difference; every difference is recorded.",
      },
    ],
    check: [
      { ur: "کیش کا دن صفر فرق کے ساتھ بند کیا", en: "Closed a cash day with zero difference" },
      {
        ur: "گنتی کی اور ایک کم پارسل پر نوٹ لکھا",
        en: "Ran a count and wrote a note for one missing parcel",
      },
      { ur: "ایک واقعہ درج کر کے بند کیا", en: "Logged and closed an incident" },
    ],
  },
  {
    id: "finance",
    title: { ur: "فنانس: بینک، ادائیگیاں اور ٹیکس", en: "Finance: bank, payouts and tax" },
    who: { ur: "فنانس (دو افراد)", en: "Finance (two people)" },
    screen: "/admin",
    steps: [
      {
        ur: "روز بینک اسٹیٹمنٹ /admin/bank پر لائیں اور ہر جمع کو پرچی سے ملائیں۔",
        en: "Daily, import the bank statement on /admin/bank and match each deposit to its slip.",
      },
      {
        ur: "/admin/payouts پر سیلر ادائیگی ایک شخص بنائے، دوسرا منظور کرے، پھر بینک پرچی لگائیں۔",
        en: "On /admin/payouts one person prepares a seller payout, another approves, then attach the bank slip.",
      },
      {
        ur: "/admin/carriers پر بس اور ٹرک والوں کی ادائیگی درج کریں؛ دوسرا شخص منظور کرے۔",
        en: "On /admin/carriers record bus and truck payments; a second person approves.",
      },
      {
        ur: "/admin/withholding پر سیلر کا NTN اور ATL چیک کریں؛ ہر ماہ اور سہ ماہی ٹیکس جمع کرا کے CPR درج کریں۔",
        en: "On /admin/withholding check seller NTN and ATL; deposit tax monthly and quarterly and record the CPR.",
      },
    ],
    never: [
      {
        ur: "اپنی ہی بنائی ہوئی ادائیگی خود منظور نہیں ہو سکتی؛ دوسرا شخص ضروری ہے۔",
        en: "You cannot approve a payment you prepared; a second person is required.",
      },
      {
        ur: "پرچی یا CPR کے بغیر کوئی ادائیگی مکمل نہ کریں۔",
        en: "Never complete a payment without its slip or CPR.",
      },
    ],
    check: [
      { ur: "بینک کی ایک لائن پرچی سے ملائی", en: "Matched one bank line to its slip" },
      {
        ur: "ایک سیلر ادائیگی بنا کر دوسرے سے منظور کرائی",
        en: "Prepared a seller payout and had it approved by the second person",
      },
      {
        ur: "ٹیکس گوشوارہ کھول کر جمع کرانے والی رقم بتائی",
        en: "Opened the tax statement and read the amount to deposit",
      },
    ],
  },
];

/** Which cards a staff role must pass before going live. */
export const CARDS_FOR_ROLE: Readonly<Record<string, readonly SopCardId[]>> = {
  hub_staff: ["hub_origin", "hub_destination"],
  counter_agent: ["counter"],
  rider: ["rider"],
  hub_manager: ["hub_origin", "hub_destination", "hub_manager"],
  finance: ["finance"],
};

export const isSopCardId = (v: string): v is SopCardId => SOP_CARDS.some((c) => c.id === v);
