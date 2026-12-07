import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SocialLinks } from "../../components/SocialLinks";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { CONTACT, TEAM, initials, mailto, whatsapp } from "../../lib/contact";

export const metadata: Metadata = {
  title: "Investors and partners",
  description:
    "Invest in or partner with Raftaar Express, a Pakistani courier built for online sellers: verified riders, a delivery code at the door and COD paid with a bank slip.",
};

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
    "In progress",
    "Booking, pickups, rider app and counters.",
  ],
  [
    "Phase 2",
    "Hubs, linehaul and money",
    "Next",
    "City hubs, sealed crates between cities, payouts.",
  ],
  ["Phase 3", "Paid pilot", "Planned", "The first paying sellers in the pilot cities."],
  ["Phase 4", "Scale", "Planned", "More cities and new delivery models."],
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
              Build Pakistan&apos;s most trusted parcel network with us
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
            <div className="rx-card" style={{ flex: "1 1 360px" }} id="contact">
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                Talk to the founder
              </h2>
              <p style={{ margin: "4px 0 0" }}>
                <strong>{CONTACT.founderName}</strong>
              </p>
              <p style={{ margin: "0 0 12px", color: "var(--rx-ink-muted)" }}>
                {CONTACT.founderRole}, Raftaar Express
              </p>
              <p style={{ margin: "0 0 4px" }}>
                Email:{" "}
                <a
                  href={mailto("Raftaar Express partnership", CONTACT.founderEmail)}
                  className="rx-ltr"
                >
                  {CONTACT.founderEmail}
                </a>
              </p>
              {CONTACT.phone ? (
                <p style={{ margin: "0 0 4px" }}>
                  Company phone and WhatsApp:{" "}
                  <a href={`tel:${CONTACT.phone}`} className="rx-ltr">
                    {CONTACT.phoneDisplay}
                  </a>
                </p>
              ) : null}
              <div style={{ marginTop: 16 }}>
                <ContactButtons subject="Raftaar Express partnership" />
              </div>
              <div style={{ marginTop: 16 }}>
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
