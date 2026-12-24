import { PARTNER_TERMS } from "@raftaar/domain";

/** "Join us" pages (T-125). Terms come from ADR 0015 via the domain package. */
export const JOIN_KINDS = ["rider", "outlet", "hub"] as const;
export type JoinKind = (typeof JOIN_KINDS)[number];
export const isJoinKind = (v: unknown): v is JoinKind => JOIN_KINDS.includes(v as JoinKind);

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
const ru = (minor: number) => `${Math.round(minor / 100).toLocaleString("en-PK")} روپے`;
const T = PARTNER_TERMS;

export const JOIN_TEXT = {
  en: {
    title: "Work with Raftaar Express",
    lead: "Pick how you want to join. Each one has its own sign-up, its own screen and its own pay.",
    applyOnline: "Apply online",
    apply: "Apply on WhatsApp",
    email: "Apply by email",
    soon: "Online application form is coming next. Until then apply on WhatsApp or email and we call you back.",
    back: "All ways to join",
    earn: "What you earn",
    need: "What you need",
    how: "How it works",
    kinds: {
      rider: {
        card: "Ride with us",
        cardText: "On foot, cycle, bike or car. Get paid for every pickup and delivery.",
        title: "Become a rider",
        earn: [
          `Freelance: ${rs(T.freelanceRider.baseStop.amountMinor)} per pickup or delivery up to ${T.freelanceRider.baseKm} km, + ${rs(T.freelanceRider.perExtraKm.amountMinor)} per extra km. Paid weekly.`,
          `If the customer is not there: ${rs(T.freelanceRider.failedAttempt.amountMinor)} for the attempt.`,
          `After ${T.permanentRider.probationMonths} months you can become permanent: basic salary (${rs(T.permanentRider.basicSalaryByProvince.punjab?.amountMinor ?? 0)} in Punjab) + ${rs(T.permanentRider.perParcel.amountMinor)} per parcel.`,
        ],
        need: [
          "CNIC",
          "A selfie",
          "Driving licence and vehicle papers (for bike or car)",
          "A smartphone",
        ],
        how: ["Apply", "Upload your documents", "We verify them", "Start taking nearby pickups"],
      },
      outlet: {
        card: "Open an outlet",
        cardText: "Run a Raftaar counter in your shop. Book walk-in parcels and earn on each one.",
        title: "Open a Raftaar outlet",
        earn: [
          `${T.outlet.commissionBps / 100}% of the delivery fee on every parcel booked at your counter.`,
          `${rs(T.outlet.perCodHandover.amountMinor)} for every cash-on-delivery parcel you hand over or collect.`,
          `One-time onboarding fee: ${rs(T.outlet.onboardingFee.majorCity.amountMinor)} in a major city, ${rs(T.outlet.onboardingFee.smallerCity.amountMinor)} in a smaller city or tehsil.`,
        ],
        need: [
          "A shop on a main road",
          "CNIC of the owner",
          "A computer or phone, printer and scale",
          "Someone at the counter during opening hours",
        ],
        how: ["Apply", "We visit your shop", "Training and counter login", "Start booking parcels"],
      },
      hub: {
        card: "Become a hub partner",
        cardText: "Have space and staff? Sort and send parcels for your city and earn on each one.",
        title: "Become a hub partner",
        earn: [
          `${rs(T.hub.perParcelHandled.amountMinor)} for every parcel received and dispatched at your hub.`,
          `Rates reviewed after ${T.hub.reviewAfterMonths} months together with you.`,
        ],
        need: [
          "Covered, secure space for parcels",
          "Staff to scan, sort and hand over",
          "Owner CNIC and business details",
          "Internet and a phone or computer",
        ],
        how: [
          "Apply",
          "We visit the site",
          "Hub set-up and staff logins",
          "Start receiving parcels",
        ],
      },
    },
  },
  ur: {
    title: "رفتار ایکسپریس کے ساتھ کام کریں",
    lead: "چنیں کہ آپ کس طرح ساتھ آنا چاہتے ہیں۔ ہر ایک کا اپنا سائن اپ، اپنی اسکرین اور اپنی کمائی ہے۔",
    applyOnline: "آن لائن درخواست دیں",
    apply: "واٹس ایپ پر درخواست دیں",
    email: "ای میل سے درخواست دیں",
    soon: "آن لائن درخواست فارم اگلے مرحلے میں آ رہا ہے۔ تب تک واٹس ایپ یا ای میل پر درخواست دیں، ہم آپ کو کال کریں گے۔",
    back: "شامل ہونے کے سب طریقے",
    earn: "آپ کی کمائی",
    need: "ضروری چیزیں",
    how: "طریقہ کار",
    kinds: {
      rider: {
        card: "ہمارے ساتھ رائیڈ کریں",
        cardText: "پیدل، سائیکل، موٹر سائیکل یا گاڑی۔ ہر پک اپ اور ڈیلیوری کی کمائی۔",
        title: "رائیڈر بنیں",
        earn: [
          `فری لانس: ${T.freelanceRider.baseKm} کلومیٹر تک ہر پک اپ یا ڈیلیوری پر ${ru(T.freelanceRider.baseStop.amountMinor)}، اس سے آگے ہر کلومیٹر ${ru(T.freelanceRider.perExtraKm.amountMinor)}۔ ادائیگی ہر ہفتے۔`,
          `گاہک نہ ملے تو کوشش کے ${ru(T.freelanceRider.failedAttempt.amountMinor)}۔`,
          `${T.permanentRider.probationMonths} مہینے بعد مستقل ہو سکتے ہیں: بنیادی تنخواہ (پنجاب میں ${ru(T.permanentRider.basicSalaryByProvince.punjab?.amountMinor ?? 0)}) + ہر پارسل پر ${ru(T.permanentRider.perParcel.amountMinor)}۔`,
        ],
        need: [
          "شناختی کارڈ",
          "سیلفی",
          "ڈرائیونگ لائسنس اور گاڑی کے کاغذات (موٹر سائیکل یا گاڑی کے لیے)",
          "اسمارٹ فون",
        ],
        how: [
          "درخواست دیں",
          "کاغذات اپلوڈ کریں",
          "ہم تصدیق کرتے ہیں",
          "قریبی پک اپ لینا شروع کریں",
        ],
      },
      outlet: {
        card: "آؤٹ لیٹ کھولیں",
        cardText: "اپنی دکان میں رفتار کاؤنٹر چلائیں، پارسل بک کریں اور ہر پارسل پر کمائیں۔",
        title: "رفتار آؤٹ لیٹ کھولیں",
        earn: [
          `آپ کے کاؤنٹر پر بک ہونے والے ہر پارسل کی ڈیلیوری فیس کا ${T.outlet.commissionBps / 100} فیصد۔`,
          `ہر کیش آن ڈیلیوری پارسل حوالے یا وصول کرنے پر ${ru(T.outlet.perCodHandover.amountMinor)}۔`,
          `ایک بار کی آن بورڈنگ فیس: بڑے شہر میں ${ru(T.outlet.onboardingFee.majorCity.amountMinor)}، چھوٹے شہر یا تحصیل میں ${ru(T.outlet.onboardingFee.smallerCity.amountMinor)}۔`,
        ],
        need: [
          "مین روڈ پر دکان",
          "مالک کا شناختی کارڈ",
          "کمپیوٹر یا فون، پرنٹر اور ترازو",
          "دکان کے اوقات میں کاؤنٹر پر بندہ",
        ],
        how: [
          "درخواست دیں",
          "ہم دکان کا دورہ کرتے ہیں",
          "تربیت اور کاؤنٹر لاگ اِن",
          "پارسل بک کرنا شروع کریں",
        ],
      },
      hub: {
        card: "ہب پارٹنر بنیں",
        cardText: "جگہ اور عملہ ہے؟ اپنے شہر کے پارسل چھانٹیں، روانہ کریں اور ہر پارسل پر کمائیں۔",
        title: "ہب پارٹنر بنیں",
        earn: [
          `آپ کے ہب پر وصول اور روانہ ہونے والے ہر پارسل پر ${ru(T.hub.perParcelHandled.amountMinor)}۔`,
          `${T.hub.reviewAfterMonths} مہینے بعد آپ کے ساتھ مل کر ریٹ کا جائزہ۔`,
        ],
        need: [
          "پارسل کے لیے چھت والی محفوظ جگہ",
          "اسکین، چھانٹی اور حوالگی کے لیے عملہ",
          "مالک کا شناختی کارڈ اور کاروبار کی تفصیل",
          "انٹرنیٹ اور فون یا کمپیوٹر",
        ],
        how: [
          "درخواست دیں",
          "ہم جگہ کا دورہ کرتے ہیں",
          "ہب سیٹ اپ اور عملے کے لاگ اِن",
          "پارسل وصول کرنا شروع کریں",
        ],
      },
    },
  },
} as const;
