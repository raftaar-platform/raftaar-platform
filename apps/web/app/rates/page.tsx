import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "../../components/InfoPage";
import { PROMISE_DAYS } from "@raftaar/domain";
import { COD_FEE, RATE_CARD, RATE_WEIGHTS } from "../../lib/public/public-info";
import { pageMeta } from "../../lib/public/seo";

export const metadata: Metadata = pageMeta("/rates", "Delivery rates");

export default function RatesPage() {
  return (
    <InfoPage
      kicker="Clear prices, no surprises"
      title="Delivery rates"
      titleUr="ڈیلیوری ریٹس"
      lead="All-in prices: fuel surcharge and 16% GST already included. The exact price is shown before you book."
      leadUr="مکمل قیمت: فیول سرچارج اور 16٪ جی ایس ٹی شامل۔ بکنگ سے پہلے حتمی قیمت دکھائی جاتی ہے۔"
    >
      <div className="rx-rate-table" role="region" aria-label="Rate card" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                Route{" "}
                <span className="rx-urdu" lang="ur">
                  روٹ
                </span>
              </th>
              {RATE_WEIGHTS.map((w) => (
                <th key={w} scope="col">
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RATE_CARD.map((r) => (
              <tr key={r.zone.en}>
                <th scope="row">
                  {r.zone.en}{" "}
                  <span className="rx-urdu" lang="ur">
                    {r.zone.ur}
                  </span>
                </th>
                {r.rs.map((v, i) => (
                  <td key={RATE_WEIGHTS[i]}>Rs {v.toLocaleString("en-PK")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="rx-info-list">
        <li>Above 2 kg: each extra kg is charged at the 1 kg price step, calculated at booking.</li>
        <li>
          Cash on delivery: {COD_FEE.percent}% of the amount collected, minimum Rs {COD_FEE.minRs}.
          It is shown on your booking and on every payout slip.
        </li>
        <li>Home pickup: pay the rider at pickup, cash or JazzCash / Easypaisa.</li>
      </ul>
      <h2 className="rx-h3" id="promise">
        On-time promise{" "}
        <span className="rx-urdu" lang="ur">
          وقت پر پہنچانے کا وعدہ
        </span>
      </h2>
      <ul className="rx-info-list">
        <li>
          Within your city: delivered within {PROMISE_DAYS.intra_city} working day of pickup.
          Between cities: within {PROMISE_DAYS.inter_city} working days. Working days are Monday to
          Saturday.
        </li>
        <li>
          If a seller&apos;s parcel arrives more than one working day after that date, the full
          delivery fee is refunded automatically in the next COD payout. No claim needed.
        </li>
        <li>
          Not refunded when the buyer could not be reached, refused or asked for another day, the
          address could not be found, or the parcel was held for a check.
        </li>
      </ul>
      <p className="rx-info-cta">
        <Link className="rx-btn rx-btn--primary" href="/send">
          Book a pickup
        </Link>
        <Link className="rx-btn rx-btn--ghost" href="/join/outlet">
          Seller account
        </Link>
      </p>
    </InfoPage>
  );
}
