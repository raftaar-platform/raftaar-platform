import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "../components/JsonLd";
import { COD_FEE, LIVE_CITIES, RATE_CARD } from "../lib/public/public-info";
import { courierServiceLd, pageMeta, SERVED_CITIES } from "../lib/public/seo";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { HeroStory } from "../components/home/HeroStory";
import { WhyDifferent } from "../components/home/WhyDifferent";
import { DeliveryCounter } from "../components/DeliveryCounter";
import { RiderRoad } from "../components/RiderRoad";
import { StatusChip } from "../components/ui/StatusChip";
import { TrackForm } from "../components/ui/TrackForm";

const CITIES = SERVED_CITIES;

function Check() {
  return (
    <svg
      aria-hidden="true"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#fff"
      strokeWidth="3"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function Icon({ d, color = "#EC0702" }: { readonly d: string; readonly color?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
    >
      <path d={d} />
    </svg>
  );
}

export const metadata: Metadata = pageMeta("/");

export default function Home() {
  return (
    <>
      <JsonLd data={courierServiceLd()} />
      <SiteHeader />
      <main>
        <section className="rx-hero">
          <div className="rx-container rx-section rx-row">
            <div className="rx-hero__copy rx-rise">
              <span className="rx-badge">
                <span className="rx-dot rx-pulse" aria-hidden="true" />
                Islamabad hub open · {LIVE_CITIES.length} cities live
              </span>
              <h1 className="rx-h1" style={{ marginTop: 24 }}>
                Your parcel, at <span style={{ color: "#FF7705" }}>Raftaar</span>.
              </h1>
              <p
                className="rx-urdu rx-hero__urdu"
                lang="ur"
                dir="rtl"
                style={{ textAlign: "start" }}
              >
                آپ کا پارسل، رفتار کے ساتھ
              </p>
              <p className="rx-lead rx-hero__lead">
                Home pickup by the nearest verified rider, a delivery code at your door, and cash on
                delivery you can trust, with every update in your inbox.
              </p>
              <TrackForm dark />
              <nav className="rx-quick" aria-label="Quick actions">
                <Link href="/send" className="rx-quick__item">
                  Book a pickup <span lang="ur">پک اپ بک کریں</span>
                </Link>
                <Link href="/rates" className="rx-quick__item">
                  Rates <span lang="ur">ریٹس</span>
                </Link>
                <Link href="/join/rider" className="rx-quick__item">
                  Earn as a rider <span lang="ur">رائیڈر بنیں</span>
                </Link>
              </nav>
            </div>

            <div className="rx-hero__card rx-rise">
              <div className="rx-parcel" aria-label="Example parcel journey">
                <div className="rx-parcel__head">
                  <div>
                    <div className="rx-parcel__eyebrow">Example parcel · مثال</div>
                    <div className="rx-parcel__awb">REPK4829135708</div>
                  </div>
                  <StatusChip state="OUT_FOR_DELIVERY" />
                </div>
                <div className="rx-progress" aria-hidden="true">
                  <span />
                </div>
                <ol className="rx-steps">
                  <li>
                    <span className="rx-step-icon rx-step-icon--done">
                      <Check />
                    </span>
                    Picked up from the seller, Islamabad
                  </li>
                  <li>
                    <span className="rx-step-icon rx-step-icon--done">
                      <Check />
                    </span>
                    Arrived in sealed crate at Rawalpindi hub
                  </li>
                  <li>
                    <span className="rx-step-icon rx-step-icon--now rx-pulse" aria-hidden="true" />
                    <strong>With your rider now</strong>
                  </li>
                  <li className="rx-muted">
                    <span className="rx-step-icon rx-step-icon--next" aria-hidden="true" />
                    Delivered with your code
                  </li>
                </ol>
                <div className="rx-code">
                  <span>Delivery code sent to your email</span>
                  <b aria-label="hidden code">•••• ••</b>
                </div>
              </div>
            </div>
          </div>
          <RiderRoad />
        </section>

        <DeliveryCounter />

        <WhyDifferent />

        <HeroStory />

        <section className="rx-trust" aria-label="Why Raftaar">
          <div className="rx-container rx-grid" style={{ ["--rx-min" as string]: "220px" }}>
            <div className="rx-trust__item">
              <Icon d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM9 12l2 2 4-4" />
              Riders verified: CNIC, licence, selfie
            </div>
            <div className="rx-trust__item">
              <Icon d="M4 10h16v11H4zM8 10V7a4 4 0 018 0v3" />
              Delivery code at the door
            </div>
            <div className="rx-trust__item">
              <Icon d="M2 6h20v12H2zM12 9a3 3 0 100 6 3 3 0 000-6z" />
              COD paid out with bank slip
            </div>
            <div className="rx-trust__item">
              <Icon d="M3 12h4l3-8 4 16 3-8h4" />
              Fair, fixed prices, no surprises
            </div>
          </div>
        </section>

        <section className="rx-audience rx-section">
          <div className="rx-container">
            <h2 className="rx-h2">Built for everyone in the delivery</h2>
            <p className="rx-lead" style={{ marginBottom: 40 }}>
              Pick who you are. Each of you gets a screen made for what you need to do.
            </p>
            <div className="rx-grid" style={{ ["--rx-min" as string]: "280px" }}>
              <Link id="send" href="/send" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#EC0702" }}>
                  <Icon d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10" color="#fff" />
                </span>
                <h3>I want to send a parcel</h3>
                <p>
                  No account needed. We pick it up from your door, you see the price first and pay
                  the rider at pickup.
                </p>
                <span className="rx-audience__cta">Book a pickup →</span>
              </Link>
              <Link id="sellers" href="/login?mode=signup" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#2E0970" }}>
                  <Icon d="M3 9l1.5-5h15L21 9M3 9h18v11H3zM9 13h6" color="#fff" />
                </span>
                <h3>I sell online</h3>
                <p>
                  Book pickups in seconds, see every parcel, and get your COD paid out with a bank
                  slip and transaction ID.
                </p>
                <span className="rx-audience__cta">Open seller dashboard →</span>
              </Link>
              <Link href="/track" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#FF7705" }}>
                  <Icon d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8" color="#fff" />
                </span>
                <h3>I&apos;m receiving a parcel</h3>
                <p>
                  Track it live, get updates by email in Urdu or English, and only hand over your
                  code when the parcel is in your hands.
                </p>
                <span className="rx-audience__cta">Track a parcel →</span>
              </Link>
              <Link id="riders" href="/join/rider" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#EC0702" }}>
                  <Icon
                    d="M6 20a3 3 0 100-6 3 3 0 000 6zM18 20a3 3 0 100-6 3 3 0 000 6zM6 17l4-8h5l3 8"
                    color="#fff"
                  />
                </span>
                <h3>I want to ride</h3>
                <p>
                  On foot, cycle, bike or car. Upload your documents, get verified, and take nearby
                  pickups at the official rate or your own offer.
                </p>
                <span className="rx-audience__cta">Become a rider →</span>
              </Link>
              <Link id="outlets" href="/join/outlet" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#2E0970" }}>
                  <Icon d="M3 10l2-6h14l2 6M4 10v10h16V10M9 20v-6h6v6" color="#fff" />
                </span>
                <h3>I have a shop</h3>
                <p>
                  Open a Raftaar outlet at your counter. Book walk-in parcels and earn a commission
                  on each one.
                </p>
                <span className="rx-audience__cta">Open an outlet →</span>
              </Link>
              <Link id="hubs" href="/join/hub" className="rx-audience__card">
                <span className="rx-audience__icon" style={{ background: "#FF7705" }}>
                  <Icon d="M3 21V9l9-6 9 6v12M7 21v-8h10v8" color="#fff" />
                </span>
                <h3>I have space and staff</h3>
                <p>
                  Become a hub partner for your city. Receive, sort and send parcels and earn on
                  each one.
                </p>
                <span className="rx-audience__cta">Become a hub partner →</span>
              </Link>
            </div>
          </div>
        </section>

        <section id="pricing" className="rx-section">
          <div className="rx-container rx-row" style={{ alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 340px" }}>
              <h2 className="rx-h2">Simple prices, in line with the market</h2>
              <p className="rx-lead" style={{ marginBottom: 8 }}>
                All-in prices: fuel surcharge and GST included. The price you see at booking is the
                price you pay.
              </p>
              <p
                className="rx-urdu"
                lang="ur"
                dir="rtl"
                style={{ marginBottom: 24, lineHeight: 2 }}
              >
                مکمل قیمت، فیول اور جی ایس ٹی شامل۔ بکنگ پر جو قیمت دیکھیں وہی ادا کریں۔
              </p>
              <Link id="book" href="/rates" className="rx-btn rx-btn--primary rx-btn--lg">
                See all rates
              </Link>
            </div>
            <div className="rx-grid" style={{ flex: "2 1 520px", ["--rx-min" as string]: "200px" }}>
              <div className="rx-price rx-price--brand">
                <div className="rx-price__label">Within your city, up to 0.5 kg</div>
                <div className="rx-price__amount">Rs {RATE_CARD[0]?.rs[0]}</div>
                <div className="rx-price__sub">1 kg Rs {RATE_CARD[0]?.rs[1]}</div>
              </div>
              <div className="rx-price rx-price--soft">
                <div className="rx-price__label">Between cities, up to 0.5 kg</div>
                <div className="rx-price__amount">Rs {RATE_CARD[1]?.rs[0]}</div>
                <div className="rx-price__sub">1 kg Rs {RATE_CARD[1]?.rs[1]}</div>
              </div>
              <div className="rx-price rx-price--warm">
                <div className="rx-price__label">Cash on delivery</div>
                <div className="rx-price__amount">{COD_FEE.percent}%</div>
                <div className="rx-price__sub">Minimum Rs {COD_FEE.minRs}</div>
              </div>
            </div>
          </div>
        </section>

        <section className="rx-cities rx-section">
          <div className="rx-container">
            <h2 className="rx-h2" style={{ marginBottom: 28 }}>
              Live in these cities
            </h2>
            <ul className="rx-pills" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {CITIES.map((c) => (
                <li key={c} className="rx-pill">
                  {c}
                </li>
              ))}
              <li className="rx-pill rx-pill--outline">
                <Link href="/cities">See all pickup points in {LIVE_CITIES.length} cities →</Link>
              </li>
            </ul>
          </div>
        </section>

        <section id="investors" className="rx-section">
          <div className="rx-container rx-row">
            <div style={{ flex: "1 1 420px" }}>
              <h2 className="rx-h2">For investors and partners</h2>
              <p className="rx-lead">
                We are building in public: every finished task ships with a short video, and every
                change runs hundreds of automated checks.
              </p>
            </div>
            <div style={{ flex: "0 1 auto" }}>
              <Link href="/investors" className="rx-btn rx-btn--primary rx-btn--lg">
                Investors and partners
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
