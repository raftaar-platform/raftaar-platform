import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { InfoPage } from "../../components/InfoPage";
import { JsonLd } from "../../components/JsonLd";
import { CONTACT } from "../../lib/public/contact";
import { pageMeta } from "../../lib/public/seo";
import { SITE_URL } from "../../lib/public/site-map";
import { TRANSPORT_PARTNERS } from "../../lib/public/story";

export const metadata: Metadata = pageMeta("/our-story", "Our story: why Raftaar Express started");

const CHAPTERS = [
  {
    en: "It started as a seller's problem",
    enT: [
      "Before Raftaar Express there was an online shop. Our founder, Muhammad Yousuf Umar, ran his own e-commerce business and lived every problem a Pakistani seller knows: parcels booked as urgent, paid for in advance, that still did not arrive on time; refunds that never came back; and no one to answer for it.",
      "Each late parcel was a customer lost and a seller's name damaged. The question became simple: if the courier is the weakest link in online selling, why not build one that sellers can trust?",
    ],
    ur: "یہ ایک سیلر کا مسئلہ تھا",
    urT: [
      "رفتار ایکسپریس سے پہلے ایک آن لائن کاروبار تھا۔ ہمارے بانی محمد یوسف عمر نے اپنا ای کامرس کاروبار چلایا اور وہ سب مسائل خود جھیلے جو ہر پاکستانی سیلر جانتا ہے: ارجنٹ بکنگ اور پیشگی ادائیگی کے باوجود پارسل وقت پر نہ پہنچنا، رقم واپس نہ ملنا، اور کوئی جواب دینے والا نہ ہونا۔",
      "ہر لیٹ پارسل ایک گاہک کا نقصان اور سیلر کی ساکھ پر دھبہ تھا۔ سوال سیدھا تھا: اگر آن لائن کاروبار کی سب سے کمزور کڑی کورئیر ہے، تو کیوں نہ ایسا کورئیر بنایا جائے جس پر سیلر بھروسہ کر سکیں؟",
    ],
  },
  {
    en: "We listened before we built",
    enT: [
      "Before launching, we sat with people who run courier operations: an HR manager and a senior executive at one of Pakistan's largest courier companies helped us understand how the work is really done, and where it breaks.",
      "We went to the field, met sellers, riders and transporters, and ran a survey of online sellers and senders: what goes wrong, what it costs them, and what they would pay to fix it. Raftaar Express is built around those answers.",
    ],
    ur: "بنانے سے پہلے سنا",
    urT: [
      "آغاز سے پہلے ہم نے کورئیر آپریشن چلانے والوں سے مشاورت کی: پاکستان کی ایک بڑی کورئیر کمپنی کے ایچ آر منیجر اور ایک سینئر افسر نے ہمیں سمجھایا کہ کام اصل میں کیسے ہوتا ہے اور کہاں ٹوٹتا ہے۔",
      "ہم فیلڈ میں گئے، سیلرز، رائیڈرز اور ٹرانسپورٹرز سے ملے، اور آن لائن سیلرز اور پارسل بھیجنے والوں کا سروے کیا: کیا غلط ہوتا ہے، اس کا کیا نقصان ہے، اور وہ اس کے حل کے لیے کیا چاہتے ہیں۔ رفتار ایکسپریس انہی جوابات پر بنی ہے۔",
    ],
  },
  {
    en: "22 January 2026: the first parcels",
    enT: [
      "Raftaar Express started operating officially on 22 January 2026. From day one the founder ran it himself: booking, pickups, routes, riders, cash and every complaint.",
      "Between cities we moved parcels on intercity buses and with transport companies, under agreements and on trust built parcel by parcel. More than a thousand deliveries were completed this way before our own software went live.",
    ],
    ur: "22 جنوری 2026: پہلے پارسل",
    urT: [
      "رفتار ایکسپریس نے 22 جنوری 2026 سے باقاعدہ کام شروع کیا۔ پہلے دن سے بانی نے خود سب کچھ چلایا: بکنگ، پک اپ، روٹ، رائیڈر، کیش اور ہر شکایت۔",
      "شہروں کے درمیان ہم نے بسوں اور ٹرانسپورٹ کمپنیوں کے ذریعے، معاہدوں اور ہر پارسل کے ساتھ بنے اعتماد پر پارسل پہنچائے۔ اپنا سافٹ ویئر لائیو ہونے سے پہلے ایک ہزار سے زیادہ ڈیلیوریاں اسی طرح مکمل ہوئیں۔",
    ],
  },
  {
    en: "Not just a courier: a problem solver",
    enT: [
      "We do not see ourselves as one more courier. We are a problem solver for every online seller and every person who needs a parcel delivered fast and safely: a verified rider, a delivery code at the door, cash on delivery paid out with a bank slip, and a person to answer when something goes wrong.",
    ],
    ur: "صرف کورئیر نہیں، مسئلے کا حل",
    urT: [
      "ہم خود کو ایک اور کورئیر نہیں سمجھتے۔ ہم ہر آن لائن سیلر اور ہر اس شخص کے لیے مسئلے کا حل ہیں جو اپنا پارسل تیز اور محفوظ پہنچانا چاہتا ہے: تصدیق شدہ رائیڈر، دروازے پر ڈیلیوری کوڈ، بینک سلپ کے ساتھ COD کی ادائیگی، اور مسئلہ ہو تو جواب دینے والا انسان۔",
    ],
  },
  {
    en: "Work for every home",
    enT: [
      "Delivery can be a living in every home. With Raftaar Express you can deliver by motorcycle, by bicycle, by public transport, or even on foot in your own neighbourhood: register, get verified, and take the parcels nearest to you.",
      "This is the part closest to our heart: to empower our young people and our own communities with honest, dignified work, and to build the company with them.",
    ],
    ur: "ہر گھر کے لیے روزگار",
    urT: [
      "ڈیلیوری ہر گھر کے لیے روزگار بن سکتی ہے۔ رفتار ایکسپریس کے ساتھ آپ موٹر سائیکل، سائیکل، پبلک ٹرانسپورٹ یا اپنے محلے میں پیدل بھی ڈیلیوری کر سکتے ہیں: رجسٹر ہوں، تصدیق کروائیں اور اپنے قریب ترین پارسل لیں۔",
      "یہی ہمارا دردِ دل ہے: اپنے نوجوانوں اور اپنے لوگوں کو باعزت اور دیانت دار روزگار دے کر بااختیار بنانا، اور ان کے ساتھ مل کر یہ ادارہ بنانا۔",
    ],
  },
  {
    en: "Now: our own platform, outlets and app",
    enT: [
      "In 2026 we built our own platform: seller accounts and bulk booking, a rider app that works offline, city hubs with sealed crates between cities, a cash desk at every outlet, and a money ledger that pays sellers on time and deposits tax correctly.",
      "We are now opening it to our first pilot sellers between Islamabad and Rawalpindi, with outlets and the app, and then city by city.",
    ],
    ur: "اب: اپنا پلیٹ فارم، آؤٹ لیٹس اور ایپ",
    urT: [
      "2026 میں ہم نے اپنا پلیٹ فارم بنایا: سیلر اکاؤنٹ اور بلک بکنگ، نیٹ کے بغیر چلنے والی رائیڈر ایپ، شہری ہب اور شہروں کے درمیان سیل شدہ کریٹ، ہر آؤٹ لیٹ پر کیش ڈیسک، اور ایسا حساب کتاب جو سیلرز کو وقت پر ادائیگی کرے اور ٹیکس درست جمع کرائے۔",
      "اب ہم اسے اسلام آباد اور راولپنڈی کے درمیان پہلے پائلٹ سیلرز کے لیے کھول رہے ہیں، آؤٹ لیٹس اور ایپ کے ساتھ، اور پھر شہر بہ شہر۔",
    ],
  },
] as const;

/** The founder's story of Raftaar Express (trust page for sellers, partners and investors). */
export default function OurStoryPage() {
  return (
    <InfoPage
      kicker="Since 22 January 2026"
      title="Our story"
      titleUr="ہماری کہانی"
      lead="Raftaar Express began with one seller's late parcels. It is now a delivery network built around what sellers, buyers and riders told us they need."
      leadUr="رفتار ایکسپریس ایک سیلر کے لیٹ پارسلوں سے شروع ہوئی۔ آج یہ ایسا ڈیلیوری نیٹ ورک ہے جو سیلرز، خریداروں اور رائیڈرز کی بتائی ہوئی ضروریات پر بنا ہے۔"
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          url: `${SITE_URL}/our-story`,
          about: {
            "@type": "Organization",
            name: "Raftaar Express",
            foundingDate: "2026-01-22",
            founder: {
              "@type": "Person",
              name: CONTACT.founderName,
              jobTitle: CONTACT.founderRole,
            },
          },
        }}
      />
      <div className="rx-story">
        {CHAPTERS.map((c) => (
          <section key={c.en} className="rx-about-card" style={{ marginBottom: 20 }}>
            <h2>{c.en}</h2>
            {c.enT.map((p) => (
              <p key={p.slice(0, 30)}>{p}</p>
            ))}
            <h3 className="rx-urdu" lang="ur" dir="rtl">
              {c.ur}
            </h3>
            {c.urT.map((p) => (
              <p key={p.slice(0, 30)} className="rx-urdu" lang="ur" dir="rtl">
                {p}
              </p>
            ))}
          </section>
        ))}

        <section className="rx-about-card" style={{ marginBottom: 20 }}>
          <h2>Transport partners we have worked with</h2>
          <p>Parcels between cities have travelled with:</p>
          <ul>
            {TRANSPORT_PARTNERS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="rx-urdu" lang="ur" dir="rtl">
            شہروں کے درمیان ہمارے پارسل ان ٹرانسپورٹ پارٹنرز کے ساتھ سفر کر چکے ہیں۔
          </p>
        </section>

        <section
          className="rx-about-card"
          style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}
        >
          <Image
            src="/team/muhammad-yousuf.webp"
            alt={CONTACT.founderName}
            width={120}
            height={120}
            className="rx-team__photo"
            unoptimized
          />
          <div style={{ flex: "1 1 260px" }}>
            <h2 style={{ marginTop: 0 }}>Muhammad Yousuf Umar</h2>
            <p className="rx-urdu" lang="ur" dir="rtl" style={{ margin: 0 }}>
              محمد یوسف عمر
            </p>
            <p>
              Founder & Chairman. Has run Raftaar Express himself since the first parcel:
              operations, routes, riders, partners and the team.
            </p>
          </div>
        </section>
      </div>
      <p className="rx-info-cta">
        <Link className="rx-btn rx-btn--primary" href="/login?mode=signup">
          Ship with us
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/join/rider">
          Deliver with us
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/investors">
          Investors and partners
        </Link>
      </p>
    </InfoPage>
  );
}
