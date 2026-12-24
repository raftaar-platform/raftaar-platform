import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "../../components/InfoPage";
import { CONTACT } from "../../lib/public/contact";
import { pageMeta } from "../../lib/public/seo";
import { SITE_URL } from "../../lib/public/site-map";
import { BOILERPLATE, DELIVERIES_BEFORE_PLATFORM, FOUNDED } from "../../lib/public/story";

export const metadata: Metadata = pageMeta("/press", "Press kit and linking to Raftaar Express");

const FACTS = [
  ["Founded", FOUNDED],
  ["Founder", `${CONTACT.founderName}, ${CONTACT.founderRole}`],
  ["Headquarters", "Islamabad, Pakistan"],
  ["Deliveries before the platform", `${DELIVERIES_BEFORE_PLATFORM.toLocaleString("en-PK")}+`],
  ["First pilot corridor", "Islamabad ↔ Rawalpindi"],
  ["Website", SITE_URL],
] as const;

const LINK_HTML = `<a href="${SITE_URL}" title="Raftaar Express - courier for online sellers in Pakistan">Raftaar Express</a>`;
const BADGE_HTML = `<a href="${SITE_URL}"><img src="${SITE_URL}/brand/logo-light.png" alt="Delivered by Raftaar Express" width="160" height="40"></a>`;

/** Press kit: facts, boilerplate, logos, and how to link to us (earns quality backlinks). */
export default function PressPage() {
  return (
    <InfoPage
      kicker="Press and partners"
      title="Press kit"
      titleUr="پریس کٹ"
      lead="Facts, a company description, our logo, and a ready link for journalists, bloggers, sellers and partners."
      leadUr="صحافیوں، بلاگرز، سیلرز اور پارٹنرز کے لیے حقائق، کمپنی کا تعارف، لوگو اور تیار لنک۔"
    >
      <section className="rx-about-card" style={{ marginBottom: 20 }}>
        <h2>Quick facts</h2>
        <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "6px 16px" }}>
          {FACTS.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt style={{ fontWeight: 700 }}>{k}</dt>
              <dd style={{ margin: 0 }}>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rx-about-card" style={{ marginBottom: 20 }}>
        <h2>About Raftaar Express (boilerplate)</h2>
        <p>{BOILERPLATE}</p>
        <p>
          The full background is in <Link href="/our-story">our story</Link>; the latest updates are
          in the <Link href="/newsroom">newsroom</Link>.
        </p>
      </section>

      <section className="rx-about-card" style={{ marginBottom: 20 }}>
        <h2>Logo</h2>
        <p>
          <a href="/brand/logo-light.png" download>
            Download the logo (PNG, for light backgrounds)
          </a>
          . Please do not stretch, recolour or add effects to it.
        </p>
      </section>

      <section className="rx-about-card" style={{ marginBottom: 20 }}>
        <h2>Link to us</h2>
        <p>
          Sellers who ship with us, partners and writers are welcome to link to Raftaar Express.
          Copy one of these into your website:
        </p>
        <p style={{ fontWeight: 600, marginBottom: 4 }}>Text link</p>
        <pre className="rx-code" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          {LINK_HTML}
        </pre>
        <p style={{ fontWeight: 600, marginBottom: 4 }}>
          &ldquo;Delivered by Raftaar Express&rdquo; badge
        </p>
        <pre className="rx-code" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          {BADGE_HTML}
        </pre>
        <p>
          Writing about online selling, COD or delivery work? Our <Link href="/guides">guides</Link>{" "}
          are free to quote with a link back.
        </p>
      </section>

      <section className="rx-about-card">
        <h2>Media contact</h2>
        <p>
          {CONTACT.founderName}, {CONTACT.founderRole}
          <br />
          Email:{" "}
          <a className="rx-ltr" href={`mailto:${CONTACT.founderEmail}?subject=Press%20enquiry`}>
            {CONTACT.founderEmail}
          </a>
          {CONTACT.phone ? (
            <>
              <br />
              Phone and WhatsApp: <span className="rx-ltr">{CONTACT.phoneDisplay}</span>
            </>
          ) : null}
        </p>
      </section>
    </InfoPage>
  );
}
