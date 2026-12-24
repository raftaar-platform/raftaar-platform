import Link from "next/link";
import { DELIVERIES_BEFORE_PLATFORM } from "../../lib/public/story";
import { SERVED_CITIES } from "../../lib/public/seo";

/** What only Raftaar does (T-512): numbers and promises, each linking to its proof. */
export function WhyDifferent() {
  const items = [
    {
      big: DELIVERIES_BEFORE_PLATFORM.toLocaleString("en-PK"),
      en: "deliveries made by hand before this platform went live",
      ur: "پلیٹ فارم سے پہلے ہاتھ سے کی گئی ڈیلیوریاں",
      href: "/our-story",
      cta: "Our story",
    },
    {
      big: String(SERVED_CITIES.length),
      en: "cities live, linked by intercity buses and return-trip trucks",
      ur: "شہر فعال، بسوں اور واپسی والے ٹرکوں سے جڑے",
      href: "/cities",
      cta: "Pickup points",
    },
    {
      big: "Rs 30",
      en: "an order to store, pick and pack your stock at our hubs",
      ur: "فی آرڈر: ہمارے ہب پر اسٹاک رکھنا، نکالنا اور پیک کرنا",
      href: "/join",
      cta: "Store with us",
    },
    {
      big: "1 code",
      en: "at every door: the parcel is handed over only with your code",
      ur: "ہر دروازے پر: پارسل صرف آپ کے کوڈ سے حوالے",
      href: "/guides",
      cta: "How it works",
    },
  ];
  return (
    <section className="rx-diff rx-section" aria-labelledby="rx-diff-h">
      <div className="rx-container">
        <h2 id="rx-diff-h" className="rx-h2">
          Not just a courier, a network built by Pakistan
        </h2>
        <p className="rx-urdu rx-diff__ur" lang="ur" dir="rtl">
          صرف کوریئر نہیں، پاکستان کا اپنا نیٹ ورک
        </p>
        <div className="rx-diff__grid">
          {items.map((i) => (
            <Link key={i.href + i.big} href={i.href} className="rx-diff__card">
              <span className="rx-diff__big rx-ltr">{i.big}</span>
              <span className="rx-diff__en">{i.en}</span>
              <span className="rx-diff__urline rx-urdu" lang="ur" dir="rtl">
                {i.ur}
              </span>
              <span className="rx-diff__cta">{i.cta} →</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
