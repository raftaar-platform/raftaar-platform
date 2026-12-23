import Image from "next/image";
import Link from "next/link";
import { HeaderLinks, HeaderLogo, HeaderMenu } from "./HeaderNav";

const NAV = [
  { href: "/track", label: "Track parcel" },
  { href: "/#sellers", label: "For sellers" },
  { href: "/rates", label: "Rates" },
  { href: "/cities", label: "Cities" },
  { href: "/guides", label: "Guides" },
  { href: "/careers", label: "Careers" },
  { href: "/newsroom", label: "Newsroom" },
] as const;

export function SiteHeader() {
  return (
    <header className="rx-header">
      <div className="rx-container rx-header__inner">
        <HeaderLogo>
          <Image
            src="/brand/logo-light.png"
            alt="Raftaar Express"
            width={1200}
            height={297}
            priority
          />
        </HeaderLogo>
        <HeaderLinks items={NAV} />
        <div className="rx-header__actions">
          <HeaderMenu items={[...NAV, { href: "/login", label: "Seller login" }]} />
          <Link href="/login" className="rx-btn rx-btn--secondary rx-header__login">
            Seller login
          </Link>
          <Link href="/send" className="rx-btn rx-btn--brand">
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
        <span>© {new Date().getFullYear()} Raftaar Express</span>
        <nav aria-label="Footer" className="rx-footer__links">
          <Link href="/about">About</Link>
          <Link href="/our-story">Our story</Link>
          <Link href="/guides">Guides</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/rates">Rates</Link>
          <Link href="/cities">Cities</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/careers">Careers</Link>
          <Link href="/status">Status</Link>
          <Link href="/newsroom">Newsroom</Link>
          <Link href="/join">Work with us</Link>
          <Link href="/investors">Investors</Link>
          <Link href="/press">Press</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
