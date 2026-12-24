import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "../../components/InfoPage";
import { pageMeta } from "../../lib/public/seo";

export const metadata: Metadata = pageMeta("/about", "About Raftaar Express");

const POINTS = [
  {
    en: "Verified riders",
    enT: "Every rider is checked before the first delivery and works from the Raftaar rider app.",
    ur: "تصدیق شدہ رائیڈرز",
    urT: "ہر رائیڈر کی پہلی ڈیلیوری سے پہلے تصدیق ہوتی ہے اور وہ رفتار ایپ سے کام کرتا ہے۔",
  },
  {
    en: "A code at every door",
    enT: "The parcel is handed over only against the buyer's one-time delivery code.",
    ur: "ہر دروازے پر کوڈ",
    urT: "پارسل صرف خریدار کے ایک وقتی ڈیلیوری کوڈ پر دیا جاتا ہے۔",
  },
  {
    en: "COD you can trust",
    enT: "Cash is recorded at the door and paid out to sellers with a bank slip.",
    ur: "قابلِ اعتماد COD",
    urT: "رقم دروازے پر درج ہوتی ہے اور بینک سلپ کے ساتھ سیلر کو ادا ہوتی ہے۔",
  },
  {
    en: "Built for sellers",
    enT: "Next: city warehouses where sellers keep stock, packed in their own brand and delivered within hours.",
    ur: "سیلرز کے لیے",
    urT: "اگلا قدم: شہری ویئر ہاؤس، جہاں سیلر کا سامان رکھا جائے، اس کی برانڈنگ میں پیک ہو اور چند گھنٹوں میں پہنچے۔",
  },
] as const;

export default function AboutPage() {
  return (
    <InfoPage
      kicker="Made in Pakistan"
      title="About Raftaar Express"
      titleUr="رفتار ایکسپریس کے بارے میں"
      lead="A Pakistani courier built for online sellers and the people who buy from them, starting in Islamabad."
      leadUr="آن لائن سیلرز اور ان کے خریداروں کے لیے بنی پاکستانی کورئیر سروس، جس کا آغاز اسلام آباد سے ہے۔"
    >
      <ul className="rx-about-grid">
        {POINTS.map((p) => (
          <li key={p.en} className="rx-about-card">
            <h2>{p.en}</h2>
            <p>{p.enT}</p>
            <h3 className="rx-urdu" lang="ur" dir="rtl">
              {p.ur}
            </h3>
            <p className="rx-urdu" lang="ur" dir="rtl">
              {p.urT}
            </p>
          </li>
        ))}
      </ul>
      <p className="rx-info-cta">
        <Link className="rx-btn rx-btn--primary" href="/cities">
          Where we are
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/our-story">
          Our story
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/investors">
          Team and investors
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/careers">
          Careers
        </Link>
      </p>
    </InfoPage>
  );
}
