/**
 * Knowledge hub articles (/guides). Plain, practical answers for online sellers, buyers and riders
 * in Pakistan, written so search and AI answer engines can quote them. Each guide carries FAQs
 * that are also published as FAQPage structured data.
 */
export interface GuideSection {
  readonly h: string;
  readonly p: readonly string[];
}

export interface Guide {
  readonly slug: string;
  readonly title: string;
  readonly titleUr: string;
  readonly description: string;
  readonly published: string;
  readonly updated: string;
  readonly audience: "sellers" | "buyers" | "riders";
  readonly sections: readonly GuideSection[];
  readonly faqs: readonly { readonly q: string; readonly a: string }[];
  readonly cta: { readonly href: string; readonly label: string };
}

export const GUIDES: readonly Guide[] = [
  {
    slug: "cod-tax-for-online-sellers-pakistan",
    title: "Tax deducted from COD for online sellers in Pakistan (2026 guide)",
    titleUr: "آن لائن سیلرز کے COD سے کٹنے والا ٹیکس: 2026 کی رہنمائی",
    description:
      "Why couriers deduct income tax and sales tax from cash on delivery, the 2% and 4% rates, the Active Taxpayers List, and how to keep more of your COD.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "sellers",
    sections: [
      {
        h: "What changed",
        p: [
          "Since the Finance Act 2025, a courier that collects cash on delivery (COD) for goods ordered online must deduct tax from the seller's COD before paying the seller, and deposit it with FBR. Every courier in Pakistan has to do this, not only Raftaar Express.",
          "Two separate deductions apply to COD for digitally ordered goods: income tax withheld under section 6A of the Income Tax Ordinance, and sales tax withheld at 2% under the Sales Tax Act's Eleventh Schedule (FBR Circular No. 02 of 2025-26).",
        ],
      },
      {
        h: "The rates",
        p: [
          "Income tax: 2% of the COD amount if your NTN is on FBR's Active Taxpayers List (ATL), and 4% if it is not. The rate is set by law; a courier cannot charge less.",
          "Sales tax: 2% of the COD amount for every seller.",
          "Example: a parcel with Rs 10,000 COD from a seller on the ATL. Income tax Rs 200 + sales tax Rs 200 = Rs 400 deducted. The same parcel from a seller not on the ATL: Rs 400 + Rs 200 = Rs 600.",
        ],
      },
      {
        h: "How to pay the lower rate",
        p: [
          "Register for an NTN and file your income tax return so your name appears on the Active Taxpayers List. Then add your NTN and STRN in your seller account; our finance team checks the ATL and switches you to the 2% income tax rate.",
          "Until the ATL check is done, the higher rate applies. Changing your NTN starts a new check.",
        ],
      },
      {
        h: "What Raftaar Express does with the tax",
        p: [
          "Every deduction is shown parcel by parcel on your COD page and payout statement, so the amount you receive always adds up.",
          "We deposit the tax with FBR and record the payment receipt (CPR). Deduction certificates for your own tax return follow from these records.",
        ],
      },
    ],
    faqs: [
      {
        q: "How much tax is deducted from COD in Pakistan?",
        a: "Income tax of 2% (sellers on the Active Taxpayers List) or 4% (others), plus 2% sales tax, all on the COD amount of goods ordered online.",
      },
      {
        q: "Can a courier deduct less than 2%?",
        a: "No. The rates are set by law and apply to every courier that collects COD for online orders.",
      },
      {
        q: "Do I need an NTN to sell online with COD?",
        a: "Yes. FBR does not allow couriers to serve online sellers who are not registered for income tax and sales tax, so we ask for your NTN and STRN when you open a seller account.",
      },
    ],
    cta: { href: "/login?mode=signup", label: "Open a seller account" },
  },
  {
    slug: "reduce-cod-returns-rto",
    title: "How to reduce COD returns (RTO) as an online seller",
    titleUr: "COD پارسل کی واپسی (RTO) کیسے کم کریں",
    description:
      "Practical steps that cut returned parcels: confirm the order, collect the right address and phone, ship fast, and give the buyer a reason to accept.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "sellers",
    sections: [
      {
        h: "Why returns hurt",
        p: [
          "A returned COD parcel costs you twice: the delivery charge and the return, plus stock that sat on the road for days. In Pakistan most online orders are paid in cash at the door, so a buyer who changes their mind simply refuses the parcel.",
        ],
      },
      {
        h: "Before you book",
        p: [
          "Confirm every order by call or WhatsApp before you hand it over. Fake and impulse orders fall away at this step.",
          "Collect a complete address with a landmark, and a phone number that the buyer answers. Most failed deliveries start with a wrong number or an address the rider cannot find.",
          "With Raftaar Express the buyer gets a message to confirm the order and can drop a map pin, so the rider goes to the right door.",
        ],
      },
      {
        h: "On the way",
        p: [
          "Ship the same day. The longer a parcel takes, the more likely the buyer has bought elsewhere.",
          "Keep the buyer informed: a tracking link and the delivery code make the parcel feel real and expected.",
        ],
      },
      {
        h: "At the door",
        p: [
          "If the buyer is not home, the rider records the reason and the parcel is tried again instead of going straight back. You can see every attempt on the parcel's timeline.",
          "Watch your numbers: if returns from one city or one product are high, fix the listing, the price or the delivery promise.",
        ],
      },
    ],
    faqs: [
      {
        q: "What is RTO in courier?",
        a: "Return to origin: the parcel could not be delivered and is sent back to the seller.",
      },
      {
        q: "What is a good RTO rate for COD orders?",
        a: "We work to keep returns under 10% of delivery outcomes during our pilot; confirming orders before booking is the biggest single step.",
      },
    ],
    cta: { href: "/rates", label: "See delivery rates" },
  },
  {
    slug: "delivery-code-how-it-works",
    title: "The delivery code: how Raftaar Express proves your parcel reached the right person",
    titleUr: "ڈیلیوری کوڈ: پارسل صحیح شخص تک پہنچنے کا ثبوت",
    description:
      "Every Raftaar Express parcel is handed over only against a one-time code sent to the buyer, with a photo and location recorded at the door.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "buyers",
    sections: [
      {
        h: "What the code is",
        p: [
          "When your parcel is on its way, you receive a one-time delivery code. The rider cannot complete the delivery without it.",
          "This protects you (nobody else can receive your parcel) and the seller (nobody can claim a parcel was delivered when it was not).",
        ],
      },
      {
        h: "At the door",
        p: [
          "Check the parcel, pay the cash on delivery amount if there is one, then tell the rider your code. The rider also takes a photo of the parcel, and the app records the time and place.",
          "If the rider has no signal, the app saves the delivery and sends it as soon as the phone is back online.",
        ],
      },
      {
        h: "If something is wrong",
        p: [
          "Do not share the code until you have the parcel in hand. If the parcel is damaged or not what you ordered, you can refuse it; the rider records the reason.",
          "You can follow every step on the tracking page and raise a complaint from the link in your messages.",
        ],
      },
    ],
    faqs: [
      {
        q: "Where do I find my delivery code?",
        a: "In the message we send you when the parcel is out for delivery. Keep it until the parcel is in your hands.",
      },
      {
        q: "Can the rider mark my parcel delivered without the code?",
        a: "No. A delivery is completed only with the buyer's code and a photo of the parcel.",
      },
    ],
    cta: { href: "/track", label: "Track a parcel" },
  },
  {
    slug: "become-a-delivery-rider-bike-cycle-on-foot",
    title: "Become a delivery rider: by motorcycle, bicycle, public transport or on foot",
    titleUr: "ڈیلیوری رائیڈر بنیں: موٹر سائیکل، سائیکل، پبلک ٹرانسپورٹ یا پیدل",
    description:
      "You do not need a motorcycle to earn with Raftaar Express. Deliver near home by bicycle, public transport or on foot; documents needed and how to apply.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "riders",
    sections: [
      {
        h: "Work with what you have",
        p: [
          "Raftaar Express riders deliver by motorcycle, car or van, but also by bicycle, by public transport, or on foot in their own neighbourhood. Parcels near you are matched to the way you travel.",
          "This means a student, a shopkeeper or anyone with a few free hours can earn from deliveries close to home.",
        ],
      },
      {
        h: "Documents",
        p: [
          "On foot or by bicycle: your CNIC (front and back) and a selfie.",
          "By motorcycle, car or van: also a driving licence and the vehicle registration papers.",
          "Every rider is verified before the first delivery. That is how sellers and buyers can trust whoever comes to the door.",
        ],
      },
      {
        h: "How it works day to day",
        p: [
          "You get your parcels in the Raftaar rider app, deliver with the buyer's code and a photo, and hand in any cash on delivery at the end of the day against a receipt. The app works even without signal.",
          "Riders start freelance and are paid for every delivery; after three months they can become permanent.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I deliver parcels without a motorcycle?",
        a: "Yes. Raftaar Express accepts riders on bicycle, public transport and on foot for deliveries near their home.",
      },
      {
        q: "What documents do I need to become a rider?",
        a: "Your CNIC and a selfie; motorcycle, car and van riders also need a driving licence and vehicle papers.",
      },
    ],
    cta: { href: "/join/rider", label: "Ride with us: pay and apply" },
  },
  {
    slug: "how-to-pack-a-parcel",
    title: "How to pack a parcel so it arrives safe",
    titleUr: "پارسل ایسے پیک کریں کہ محفوظ پہنچے",
    description:
      "Box, filling, sealing and labelling: a simple packing checklist for online sellers sending clothes, cosmetics, electronics and fragile items.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "sellers",
    sections: [
      {
        h: "Choose the right outer pack",
        p: [
          "Clothes and soft goods: a strong plastic flyer, double-sealed. Anything that can break or bend: a corrugated box with a little room on every side.",
          "Reuse boxes only if they are still stiff and the old labels are removed or covered.",
        ],
      },
      {
        h: "Fill and seal",
        p: [
          "Fill empty space so nothing moves when you shake the box. Wrap bottles and glass separately and tape their lids.",
          "Seal every seam with wide tape in an H pattern: along the middle and across both ends.",
        ],
      },
      {
        h: "Label",
        p: [
          "Stick one printed label on the largest flat side, and cover nothing with tape over the barcode. Raftaar Express labels are 4×6 and print from your seller account.",
          "Weigh the packed parcel, not just the product: the price is based on the packed weight.",
        ],
      },
    ],
    faqs: [
      {
        q: "Is the courier charge based on the product or the packed parcel?",
        a: "On the packed parcel, so weigh it after packing.",
      },
    ],
    cta: { href: "/rates", label: "See delivery rates" },
  },
  {
    slug: "book-many-parcels-with-a-csv",
    title: "Book many parcels at once with a CSV file",
    titleUr: "CSV فائل سے ایک ساتھ کئی پارسل بک کریں",
    description:
      "Move your order list from Excel or WhatsApp into Raftaar Express in one upload: the template, the checks before booking, and printing labels.",
    published: "2026-12-23",
    updated: "2026-12-23",
    audience: "sellers",
    sections: [
      {
        h: "The template",
        p: [
          "Download the CSV template from the bulk booking page. Each row is one parcel: buyer name, phone, address, city, weight, and the cash on delivery amount if any.",
          "You can fill it in Excel or Google Sheets and save it as CSV.",
        ],
      },
      {
        h: "Check before you book",
        p: [
          "Upload the file and we check every row first: cities we serve, phone numbers, weights and your COD limit. Nothing is booked until the rows are right.",
          "Fix any row we flag and upload again, or book the good rows and correct the rest later.",
        ],
      },
      {
        h: "Labels and pickup",
        p: [
          "Print all labels in one go, stick them on, and request a pickup. Every parcel gets its own tracking number.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I import my orders from Excel?",
        a: "Yes. Save your sheet as CSV in our template's columns and upload it on the bulk booking page.",
      },
    ],
    cta: { href: "/seller/book/bulk/template", label: "Download the CSV template" },
  },
];

export const guideBySlug = (slug: string): Guide | undefined => GUIDES.find((g) => g.slug === slug);
