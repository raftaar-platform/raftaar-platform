import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "../../components/InfoPage";
import { GUIDES } from "../../lib/public/guides";
import { pageMeta } from "../../lib/public/seo";

export const metadata: Metadata = pageMeta(
  "/guides",
  "Guides for online sellers, buyers and riders",
);

const AUDIENCE = { sellers: "For sellers", buyers: "For buyers", riders: "For riders" } as const;

/** Knowledge hub: practical guides (SEO and AI answer engines). */
export default function GuidesPage() {
  return (
    <InfoPage
      kicker="Knowledge hub"
      title="Guides"
      titleUr="رہنمائی"
      lead="Plain answers on shipping, cash on delivery, tax and delivery work in Pakistan."
      leadUr="پاکستان میں شپنگ، کیش آن ڈیلیوری، ٹیکس اور ڈیلیوری کے کام پر سیدھے جواب۔"
    >
      <ul className="rx-about-grid">
        {GUIDES.map((g) => (
          <li key={g.slug} className="rx-about-card">
            <span className="rx-field__hint">{AUDIENCE[g.audience]}</span>
            <h2>
              <Link href={`/guides/${g.slug}`}>{g.title}</Link>
            </h2>
            <p className="rx-urdu" lang="ur" dir="rtl">
              {g.titleUr}
            </p>
            <p>{g.description}</p>
          </li>
        ))}
      </ul>
    </InfoPage>
  );
}
