import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InfoPage } from "../../../components/InfoPage";
import { JsonLd } from "../../../components/JsonLd";
import { citySlug, COD_FEE, LAUNCHES, RATE_CARD } from "../../../lib/public/public-info";
import { SITE_URL } from "../../../lib/public/site-map";

/** T-537: one page per live city, so "courier in <city>" searches find the local points. */
const live = () => LAUNCHES.filter((c) => c.status === "live");
const find = (slug: string) => live().find((c) => citySlug(c.city.en) === slug);

export function generateStaticParams(): { city: string }[] {
  return live().map((c) => ({ city: citySlug(c.city.en) }));
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ city: string }>;
}): Promise<Metadata> {
  const c = find((await params).city);
  if (!c) return {};
  const path = `/cities/${citySlug(c.city.en)}`;
  const description = `Courier and cash on delivery in ${c.city.en}: home pickup by a verified rider, drop-off at ${
    c.points?.map((p) => p.en).join(", ") || "our points"
  }, same city from Rs ${RATE_CARD[0]?.rs[0] ?? 157}.`;
  return {
    title: `Courier service in ${c.city.en}`,
    description,
    alternates: { canonical: path },
    openGraph: {
      url: `${SITE_URL}${path}`,
      siteName: "Raftaar Express",
      locale: "en_PK",
      type: "website",
    },
  };
}

export default async function CityPage({ params }: { readonly params: Promise<{ city: string }> }) {
  const c = find((await params).city);
  if (!c) notFound();
  const sameCity = RATE_CARD[0]?.rs[0] ?? 157;
  const otherCity = RATE_CARD[1]?.rs[0] ?? 274;
  return (
    <InfoPage
      kicker="Live"
      title={`Courier service in ${c.city.en}`}
      titleUr={`${c.city.ur} میں کوریئر سروس`}
      lead={`Home pickup by a verified rider, a delivery code at the door, and cash on delivery paid out on time. Same city from Rs ${sameCity}, other cities from Rs ${otherCity}.`}
      leadUr={`تصدیق شدہ رائیڈر کے ذریعے گھر سے پک اپ، دروازے پر ڈیلیوری کوڈ، اور وقت پر COD کی ادائیگی۔ اسی شہر میں Rs ${sameCity} سے، دوسرے شہروں کے لیے Rs ${otherCity} سے۔`}
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          serviceType: "Courier and cash-on-delivery parcel service",
          name: `Raftaar Express courier in ${c.city.en}`,
          provider: { "@type": "Organization", name: "Raftaar Express", url: SITE_URL },
          areaServed: { "@type": "City", name: c.city.en },
          url: `${SITE_URL}/cities/${citySlug(c.city.en)}`,
        }}
      />
      {c.points?.length ? (
        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Pickup and drop-off points · پک اپ اور ڈراپ آف پوائنٹس
          </h2>
          <ul className="rx-city__points">
            {c.points.map((pt) => (
              <li key={pt.en}>
                <span>📍 {pt.en}</span>
                <span className="rx-urdu" lang="ur" dir="rtl">
                  {pt.ur}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="rx-card" style={{ marginTop: 16 }}>
        <h2 className="rx-h3" style={{ marginTop: 0 }}>
          Why sellers in {c.city.en} choose us
        </h2>
        <ul>
          <li>A rider comes to your shop or home; the buyer gets a one-time delivery code.</li>
          <li>
            Cash on delivery: {COD_FEE.percent}% (at least Rs {COD_FEE.minRs}), paid to you on time
            with a bank slip.
          </li>
          <li>More than one working day late? The delivery fee comes back to you automatically.</li>
          <li>Track every parcel; book from our site, a spreadsheet, the API or WooCommerce.</li>
        </ul>
      </section>
      <p className="rx-info-cta">
        <Link className="rx-btn rx-btn--primary" href="/send">
          Book a pickup
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/join">
          Open a seller account
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/rates">
          All rates
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/cities">
          All cities
        </Link>
      </p>
    </InfoPage>
  );
}
