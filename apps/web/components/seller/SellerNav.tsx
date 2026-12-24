import Link from "next/link";
import { SELLER_SECTIONS, sectionHref, type SellerSection } from "../../lib/seller/seller-sections";
import { SELLER_TEXT } from "../../lib/seller/seller-text";

/** Seller side menu: every item is a real link (founder feedback 30 Nov). */
export function SellerNav({ lang, active }: { lang: "en" | "ur"; active: SellerSection }) {
  const t = SELLER_TEXT[lang];
  return (
    <nav className="rx-dash__nav" aria-label="Seller">
      {t.nav.map((label, i) => {
        const s = SELLER_SECTIONS[i] ?? "";
        const on = s === active;
        return (
          <Link
            key={label}
            href={sectionHref(s, lang)}
            className={`rx-dash__navitem ${on ? "is-active" : ""}`}
            aria-current={on ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
      <p className="rx-dash__help">{t.help}</p>
    </nav>
  );
}
