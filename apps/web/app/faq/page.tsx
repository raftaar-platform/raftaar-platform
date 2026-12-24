import type { Metadata } from "next";
import { InfoPage } from "../../components/InfoPage";
import { JsonLd } from "../../components/JsonLd";
import { FAQS } from "../../lib/public/public-info";
import { faqLd, pageMeta } from "../../lib/public/seo";

export const metadata: Metadata = pageMeta("/faq", "Questions and answers");

export default function FaqPage() {
  return (
    <InfoPage
      kicker="Help"
      title="Questions and answers"
      titleUr="سوال و جواب"
      lead="Tracking, the delivery code, rates, COD payouts and joining Raftaar."
      leadUr="ٹریکنگ، ڈیلیوری کوڈ، ریٹس، COD ادائیگیاں اور رفتار میں شمولیت۔"
    >
      <JsonLd data={faqLd(FAQS)} />
      <div className="rx-faq">
        {FAQS.map((f) => (
          <details key={f.q.en} className="rx-faq__item">
            <summary>
              <span>{f.q.en}</span>
              <span className="rx-urdu" lang="ur" dir="rtl">
                {f.q.ur}
              </span>
            </summary>
            <p>{f.a.en}</p>
            <p className="rx-urdu" lang="ur" dir="rtl">
              {f.a.ur}
            </p>
          </details>
        ))}
      </div>
    </InfoPage>
  );
}
