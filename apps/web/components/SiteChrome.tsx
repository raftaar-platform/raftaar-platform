import Image from "next/image";
import Link from "next/link";
import { CONTACT } from "../lib/contact";
import { SocialLinks } from "./SocialLinks";

const NAV = [
  { href: "/track", label: "Track parcel" },
  { href: "/#sellers", label: "For sellers" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#riders", label: "Ride with us" },
  { href: "/investors", label: "Investors" },
] as const;

export function SiteHeader() {
  return (
    <header className="rx-header">
      <div className="rx-container rx-header__inner">
        <Link href="/" className="rx-header__logo" aria-label="Raftaar Express home">
          <Image
            src="/brand/logo-light.png"
            alt="Raftaar Express"
            width={1200}
            height={297}
            priority
          />
        </Link>
        <nav className="rx-header__nav" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="rx-header__actions">
          <details className="rx-menu">
            <summary aria-label="Open menu">
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#2E0970"
                strokeWidth="2"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </summary>
            <nav className="rx-menu__panel" aria-label="Menu">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href}>
                  {n.label}
                </Link>
              ))}
              <Link href="/login">Seller login</Link>
            </nav>
          </details>
          <Link href="/login" className="rx-btn rx-btn--secondary rx-header__login">
            Seller login
          </Link>
          <Link href="/#book" className="rx-btn rx-btn--brand">
            Book a pickup
          </Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="rx-footer">
      <div className="rx-container rx-footer__inner">
        <div>
          <div>© {new Date().getFullYear()} Raftaar Express</div>
          <div className="rx-footer__contact">
            <a href={`tel:${CONTACT.phone}`} className="rx-ltr">
              {CONTACT.phoneDisplay}
            </a>
            <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          </div>
        </div>
        <SocialLinks tone="dark" />
        <div className="rx-footer__links">
          <Link href="/investors">Investors and partners</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/#riders">Careers for riders</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </div>
    </footer>
  );
}
