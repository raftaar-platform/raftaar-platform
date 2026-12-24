import type { Metadata } from "next";
import Link from "next/link";
import { DeliveryCounter } from "../../components/DeliveryCounter";
import { InfoPage } from "../../components/InfoPage";
import { citySlug, LAUNCHES, LIVE_CITIES, type LaunchStatus } from "../../lib/public/public-info";
import { pageMeta } from "../../lib/public/seo";

export const metadata: Metadata = pageMeta("/cities", "Cities and pickup points");

const LABEL: Record<LaunchStatus, string> = {
  live: "Live",
  next: "Next city",
  planned: "Building the team",
};

export default function CoveragePage() {
  return (
    <InfoPage
      kicker={`Live in ${LIVE_CITIES.length} cities`}
      title="Cities we serve"
      titleUr="ہمارے شہر"
      lead="Drop off or pick up parcels at our points below. Every city has verified riders and partner outlets, and we keep opening new ones."
      leadUr="نیچے دیے گئے پوائنٹس پر پارسل دیں یا وصول کریں۔ ہر شہر میں تصدیق شدہ رائیڈرز اور پارٹنر آؤٹ لیٹس ہیں، اور نئے پوائنٹس کھلتے رہتے ہیں۔"
    >
      <DeliveryCounter />
      <ul className="rx-city-grid">
        {LAUNCHES.map((c) => (
          <li key={c.city.en} className={`rx-city rx-city--${c.status}`}>
            <span className="rx-city__tag">{LABEL[c.status]}</span>
            <span className="rx-city__name">
              {c.status === "live" ? (
                <Link href={`/cities/${citySlug(c.city.en)}`}>{c.city.en}</Link>
              ) : (
                c.city.en
              )}
            </span>
            <span className="rx-urdu rx-city__ur" lang="ur" dir="rtl">
              {c.city.ur}
            </span>
            <span className="rx-city__when">{c.when.en}</span>
            <span className="rx-urdu rx-city__when-ur" lang="ur" dir="rtl">
              {c.when.ur}
            </span>
            {c.points?.length ? (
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
            ) : null}
          </li>
        ))}
      </ul>
      <p className="rx-info-cta">
        <Link className="rx-btn rx-btn--primary" href="/join/rider">
          Ride in your city
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/join/outlet">
          Open an outlet
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/newsroom">
          Launch news
        </Link>
      </p>
    </InfoPage>
  );
}
