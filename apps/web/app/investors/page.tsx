import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Image from "next/image";
import Link from "next/link";
import { SocialLinks } from "../../components/SocialLinks";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { CONTACT, TEAM, initials, mailto, whatsapp } from "../../lib/public/contact";
import { DELIVERIES_BEFORE_PLATFORM, FOUNDED, TRANSPORT_PARTNERS } from "../../lib/public/story";

export const metadata: Metadata = pageMeta("/investors", "Investors and partners");

const BUILT = [
  ["Live web app", "Installable on any phone, in Urdu and English."],
  ["Seller accounts", "Email-code login and a seller dashboard on real data."],
  ["Public tracking", "A parcel timeline anyone can check, with privacy and rate limits."],
  ["Pricing engine", "Prices match the published rate card, checked by automated tests."],
  ["Money ledger", "COD, fees and tax posted to accounts that cannot be edited or deleted."],
  ["Seller payouts", "Clear rules for what each seller is owed and when it is paid."],
  ["Rider checks", "Documents verified per vehicle type before a rider gets work."],
  ["Booking and labels", "Single and bulk booking, printable 4×6 labels, pickup requests."],
  ["Buyer confirmation", "Buyers confirm the order, pin their location or cancel before pickup."],
  ["Hub and rider", "Hub scan-in and hand-over; delivery with photo, location and buyer code."],
  [
    "Staff security",
    "Two-step sign-in for admin and finance; staff work only from registered devices.",
  ],
  ["Daily backups", "The database is backed up every night automatically."],
] as const;

/** T-129: each partner type goes to its own page; email only where no page exists yet. */
type Link2 = { readonly href: string; readonly label: string };
const WAYS: readonly { title: string; body: string; subject: string; links: readonly Link2[] }[] = [
  {
    title: "Invest",
    body: "Back the network as it opens in its first cities. We share the business plan, the numbers and the build progress with serious investors.",
    subject: "Investment enquiry: Raftaar Express",
    links: [] as readonly Link2[],
  },
  {
    title: "Run a hub or outlet",
    body: "Own a shop or space in your city? Become a pickup and drop point and earn on every parcel that passes through it.",
    subject: "Hub / outlet partnership: Raftaar Express",
    links: [
      { href: "/join/outlet", label: "Open an outlet →" },
      { href: "/join/hub", label: "Become a hub partner →" },
    ],
  },
  {
    title: "Fleet and riders",
    body: "Bring riders or vehicles (foot, cycle, bike, car or van). Every rider is verified before taking work, and paid on clear rates.",
    subject: "Fleet partnership: Raftaar Express",
    links: [{ href: "/join/rider", label: "Ride with us: pay and apply →" }],
  },
  {
    title: "Transport partners",
    body: "Bus and cargo operators can carry sealed parcel crates between cities on fixed routes, with every hand-over confirmed.",
    subject: "Transport partnership: Raftaar Express",
    links: [] as readonly Link2[],
  },
  {
    title: "Business shipping",
    body: "Brands and stores with regular volume get a dedicated account, pickups on schedule and a single monthly statement.",
    subject: "Business shipping: Raftaar Express",
    links: [{ href: "/login?mode=signup", label: "Open a business account →" }],
  },
];

const PHASES = [
  [
    "Phase 0",
    "Foundation",
    "Complete",
    "Database, money rules, pricing, email, hosting and design.",
  ],
  [
    "Phase 1",
    "Sellers, riders and counters",
    "Complete",
    "Seller accounts, single and bulk booking, pickups, rider app with delivery code, counters and cash desk.",
  ],
  [
    "Phase 2",
    "Hubs, linehaul and money",
    "Complete",
    "City hubs, sealed crates on intercity buses, carrier payments, seller payouts and tax withheld on COD.",
  ],
  [
    "Phase 3",
    "Paid pilot",
    "In progress",
    "Staff trained, first pilot sellers onboarding, go-live between Islamabad and Rawalpindi, daily KPI review.",
  ],
  [
    "Phase 4",
    "Scale",
    "Planned",
    "More cities, city warehouses for sellers and new delivery models.",
  ],
] as const;

/** Market context, with sources (checked Dec 2026). */
const MARKET = [
  {
    figure: "$7.7bn",
    text: "Pakistan's e-commerce volume in 2024, of which retail e-commerce was $5.4bn.",
    source: "PCMI, via Profit (Pakistan Today), Mar 2025",
    href: "https://profit.pakistantoday.com.pk/2025/03/29/pakistans-e-commerce-sector-hits-7-7bn-in-2024-smes-face-challenges-in-tapping-global-market-report/",
  },
  {
    figure: "75%",
    text: "of Pakistani online shoppers prefer cash on delivery, so every order needs a courier that handles cash honestly.",
    source: "PCMI, via Business Recorder, Mar 2025",
    href: "https://www.brecorder.com/news/40356129",
  },
  {
    figure: "$2.95bn",
    text: "Pakistan courier, express and parcel market in 2025, forecast at $3.74bn by 2031; business-to-consumer parcels are about half.",
    source: "Mordor Intelligence",
    href: "https://www.mordorintelligence.com/industry-reports/pakistan-courier-express-and-parcel-cep-market",
  },
] as const;

const MODEL = [
  [
    "Delivery fee",
    "Per parcel by distance and weight, all charges included; same city from Rs 157 for 0.5 kg.",
  ],
  ["COD service fee", "A small fee on cash collected for the seller, with a published minimum."],
  [
    "Business accounts",
    "Scheduled pickups, bulk booking and one monthly statement for regular shippers.",
  ],
  [
    "Next: fulfilment",
    "City warehouses where sellers keep stock, packed in their brand and delivered within hours.",
  ],
] as const;

const STEPS = [
  "A short introduction call with the founder.",
  "We share the plan and numbers under a confidentiality agreement.",
  "A visit to an outlet, or a small pilot together.",
  "A written agreement with clear terms.",
] as const;

function ContactButtons({ subject }: { subject: string }) {
  return (
    <div className="rx-pills" style={{ gap: 12 }}>
      <a href={mailto(subject)} className="rx-btn rx-btn--brand rx-btn--lg">
        Email the founder
      </a>
      {CONTACT.phone ? (
        <>
          <a href={`tel:${CONTACT.phone}`} className="rx-btn rx-btn--secondary rx-btn--lg">
            Call
          </a>
          <a
            href={whatsapp(`Assalam-o-Alaikum, I'd like to talk about ${subject}.`)}
            className="rx-btn rx-btn--secondary rx-btn--lg"
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
        </>
      ) : null}
    </div>
  );
}

export default function InvestorsPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="rx-section rx-inv-hero">
          <div className="rx-container">
            <span className="rx-tag rx-tag--brand">Investors and partners</span>
            <h1 className="rx-h1" style={{ maxWidth: 820 }}>
              A delivery network built from a seller&apos;s own problem
            </h1>
            <p className="rx-lead" style={{ maxWidth: 720 }}>
              Raftaar Express is a courier made for online sellers and the people they ship to:
              verified riders, a delivery code at the door, and cash on delivery paid out with a
              bank slip. We build in public, and every change runs through automated checks before
              it goes live.
            </p>
            <ContactButtons subject="Raftaar Express partnership" />
          </div>
        </section>

        <section className="rx-section">
          <div className="rx-container">
            <div className="rx-inv-grid rx-inv-grid--4">
              <div className="rx-inv-built">
                <strong>{FOUNDED}</strong>
                <span>Operating since</span>
              </div>
              <div className="rx-inv-built">
                <strong>{DELIVERIES_BEFORE_PLATFORM.toLocaleString("en-PK")}+</strong>
                <span>Deliveries before our own platform went live</span>
              </div>
              <div className="rx-inv-built">
                <strong>Islamabad ↔ Rawalpindi</strong>
                <span>First pilot corridor, then city by city</span>
              </div>
              <div className="rx-inv-built">
                <strong>Founder-operated</strong>
                <span>Run by the founder from the first parcel</span>
              </div>
            </div>
          </div>
        </section>

        <section className="rx-section rx-inv-band">
          <div className="rx-container">
            <h2 className="rx-h2">Why Raftaar Express exists</h2>
            <p className="rx-lead" style={{ maxWidth: 820 }}>
              Our founder ran an online business and saw parcels paid for in advance arrive late,
              refunds never returned and sellers left without answers. Before building, we consulted
              people who run courier operations, met sellers, riders and transporters in the field
              and surveyed online sellers. Raftaar Express is the answer to what they told us: not
              one more courier, but a problem solver for sellers, and honest work for riders on a
              motorcycle, a bicycle, public transport or on foot.
            </p>
            <Link href="/our-story" className="rx-inv-link">
              Read the full story →
            </Link>
          </div>
        </section>

        <section className="rx-section">
          <div className="rx-container">
            <h2 className="rx-h2">The market</h2>
            <div className="rx-inv-grid">
              {MARKET.map((m) => (
                <article key={m.figure} className="rx-card rx-inv-card">
                  <h3 className="rx-h2" style={{ margin: 0 }}>
                    {m.figure}
                  </h3>
                  <p>{m.text}</p>
                  <a
                    href={m.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rx-field__hint"
                  >
                    Source: {m.source}
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="rx-section rx-inv-band">
          <div className="rx-container">
            <h2 className="rx-h2">Business model</h2>
            <div className="rx-inv-grid rx-inv-grid--4">
              {MODEL.map(([title, body]) => (
                <div key={title} className="rx-inv-built">
                  <strong>{title}</strong>
                  <span>{body}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rx-section">
          <div className="rx-container">
            <h2 className="rx-h2">Transport partners we have worked with</h2>
            <ul className="rx-pills" style={{ gap: 12, listStyle: "none", padding: 0 }}>
              {TRANSPORT_PARTNERS.map((p) => (
                <li key={p} className="rx-chip rx-chip--neutral">
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rx-section">
          <div className="rx-container">
            <h2 className="rx-h2">Ways to work with us</h2>
            <div className="rx-inv-grid">
              {WAYS.map((w) => (
                <article key={w.title} className="rx-card rx-inv-card">
                  <h3 className="rx-h3">{w.title}</h3>
                  <p>{w.body}</p>
                  {w.links.length > 0 ? (
                    w.links.map((l) => (
                      <Link key={l.href} href={l.href} className="rx-inv-link">
                        {l.label}
                      </Link>
                    ))
                  ) : (
                    <a href={mailto(w.subject)} className="rx-inv-link">
                      Email us about this →
                    </a>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="rx-section rx-inv-band">
          <div className="rx-container">
            <h2 className="rx-h2">Already built and live</h2>
            <p className="rx-lead">Working software, not slides.</p>
            <div className="rx-inv-grid rx-inv-grid--4">
              {BUILT.map(([title, body]) => (
                <div key={title} className="rx-inv-built">
                  <strong>{title}</strong>
                  <span>{body}</span>
                </div>
              ))}
            </div>
            <p style={{ marginTop: 20 }}>
              See it yourself: <Link href="/track">track a parcel</Link> or{" "}
              <Link href="/login?mode=signup">open a seller account</Link>.
            </p>
          </div>
        </section>

        <section className="rx-section">
          <div className="rx-container">
            <h2 className="rx-h2">Roadmap</h2>
            <ol className="rx-inv-roadmap">
              {PHASES.map(([phase, name, state, body]) => (
                <li key={phase} className={state === "Complete" ? "is-done" : ""}>
                  <div className="rx-inv-roadmap__head">
                    <span className="rx-inv-roadmap__phase">{phase}</span>
                    <strong>{name}</strong>
                    <span className={`rx-tag ${state === "Complete" ? "rx-tag--done" : ""}`}>
                      {state}
                    </span>
                  </div>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="rx-section" aria-labelledby="team-title">
          <div className="rx-container">
            <h2 id="team-title" className="rx-h2">
              Leadership
            </h2>
            <div className="rx-team">
              {TEAM.map((m) => (
                <article key={m.name} className="rx-card rx-team__card">
                  {m.photo ? (
                    <Image
                      src={m.photo}
                      alt={m.name}
                      width={120}
                      height={120}
                      className="rx-team__photo"
                      unoptimized
                    />
                  ) : (
                    <div className="rx-team__photo rx-team__initials" aria-hidden="true">
                      {initials(m.name)}
                    </div>
                  )}
                  <div>
                    <h3 className="rx-h3" style={{ marginBottom: 2 }}>
                      {m.name}
                    </h3>
                    <p className="rx-team__role">{m.role}</p>
                    <p className="rx-team__bio">{m.bio}</p>
                    {m.linkedin ? (
                      <a
                        href={m.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rx-inv-link"
                      >
                        LinkedIn profile →
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="rx-section rx-inv-band">
          <div className="rx-container rx-row" style={{ gap: 32, alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 360px" }}>
              <h2 className="rx-h2">How we start</h2>
              <ol className="rx-inv-steps">
                {STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
            <div className="rx-founder" style={{ flex: "1 1 360px" }} id="contact">
              <div className="rx-founder__head">
                <Image
                  src="/team/muhammad-yousuf.webp"
                  alt={CONTACT.founderName}
                  width={72}
                  height={72}
                  className="rx-founder__photo"
                  unoptimized
                />
                <div>
                  <p className="rx-founder__kicker">Talk to the founder</p>
                  <h2 className="rx-founder__name">{CONTACT.founderName}</h2>
                  <p className="rx-founder__role">{CONTACT.founderRole}, Raftaar Express</p>
                </div>
              </div>
              <div className="rx-founder__body">
                <div className="rx-founder__ways">
                  <a
                    className="rx-founder__way rx-founder__way--main"
                    href={mailto("Raftaar Express partnership", CONTACT.founderEmail)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M3 6h18v12H3z M3 7l9 6 9-6" />
                    </svg>
                    <span>
                      <strong>Email</strong>
                      <span className="rx-ltr">{CONTACT.founderEmail}</span>
                    </span>
                  </a>
                  {CONTACT.phone ? (
                    <>
                      <a
                        className="rx-founder__way"
                        href={whatsapp(
                          "Assalam-o-Alaikum, I'd like to talk about Raftaar Express partnership.",
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 20l1.4-4.2A8 8 0 1 1 8.4 19z" />
                        </svg>
                        <span>
                          <strong>WhatsApp</strong>
                          <span className="rx-ltr">{CONTACT.phoneDisplay}</span>
                        </span>
                      </a>
                      <a className="rx-founder__way" href={`tel:${CONTACT.phone}`}>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />
                        </svg>
                        <span>
                          <strong>Call</strong>
                          <span className="rx-ltr">{CONTACT.phoneDisplay}</span>
                        </span>
                      </a>
                    </>
                  ) : null}
                </div>
                <p className="rx-founder__note">Write or call in Urdu or English.</p>
                <SocialLinks />
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
