import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { SocialLinks } from "../../components/SocialLinks";
import { CONTACT, mailto, whatsapp } from "../../lib/contact";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Call, WhatsApp or email Raftaar Express, and follow us on Facebook, Instagram, LinkedIn, YouTube and TikTok.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-contact">
        <h1>Contact us</h1>
        <p className="rx-contact__lead">
          Questions about a parcel, a seller account or working with us? We reply on WhatsApp and
          email.
        </p>
        <p className="rx-contact__lead rx-urdu" lang="ur" dir="rtl">
          پارسل، سیلر اکاؤنٹ یا ہمارے ساتھ کام کے بارے میں سوال؟ واٹس ایپ یا ای میل کریں۔
        </p>

        <div className="rx-contact__grid">
          <a
            className="rx-contact__item"
            href={whatsapp("Assalam-o-Alaikum, I have a question for Raftaar Express.")}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="rx-contact__label">WhatsApp</span>
            <span className="rx-contact__value rx-ltr">{CONTACT.phoneDisplay}</span>
            <span className="rx-contact__hint">Fastest reply</span>
          </a>
          <a className="rx-contact__item" href={`tel:${CONTACT.phone}`}>
            <span className="rx-contact__label">Call</span>
            <span className="rx-contact__value rx-ltr">{CONTACT.phoneDisplay}</span>
            <span className="rx-contact__hint">Company number</span>
          </a>
          <a className="rx-contact__item" href={mailto("Question for Raftaar Express")}>
            <span className="rx-contact__label">Email</span>
            <span className="rx-contact__value rx-ltr">{CONTACT.email}</span>
            <span className="rx-contact__hint">For anything in writing</span>
          </a>
        </div>

        <section className="rx-contact__more">
          <h2>Already applied as a seller?</h2>
          <p>
            Quote your application number (it starts with RXS-) so we can find your account straight
            away. You can see it on your <Link href="/seller/onboarding">seller page</Link>.
          </p>
          <h2>Investors and partners</h2>
          <p>
            See <Link href="/investors">ways to partner</Link> with Raftaar Express.
          </p>
          <h2>Follow us</h2>
          <SocialLinks />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
