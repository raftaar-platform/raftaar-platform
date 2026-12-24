import { createShop } from "../../app/dukaan/actions";
import { DUKAAN_TEXT, type DukaanLang } from "../../lib/dukaan/dukaan-text";
import { Banner } from "../ui/Feedback";

/** First visit: name the shop (and optionally link the seller account). */
export function ShopSetup({
  lang,
  sellerId,
  error,
}: {
  readonly lang: DukaanLang;
  readonly sellerId: string | null;
  readonly error: string | null;
}) {
  const t = DUKAAN_TEXT[lang];
  return (
    <form action={createShop} className="rx-card rx-dukaan__setup">
      <h2 className="rx-h3">{t.setupTitle}</h2>
      {error ? <Banner tone="warning">{error === "failed" ? t.notSaved : t.bad}</Banner> : null}
      <input type="hidden" name="lang" value={lang} />
      <label className="rx-field">
        <span className="rx-field__label">{t.shopName}</span>
        <input className="rx-input" name="name" required minLength={2} maxLength={80} />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.city}</span>
        <input className="rx-input" name="city" maxLength={60} />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.phone}</span>
        <input className="rx-input rx-ltr" name="phone" inputMode="tel" dir="ltr" />
        <span className="rx-field__hint">{t.phoneHint}</span>
      </label>
      {sellerId ? (
        <label className="rx-check">
          <input type="checkbox" name="seller" value={sellerId} defaultChecked /> {t.linkSeller}
        </label>
      ) : null}
      <button className="rx-btn rx-btn--primary rx-btn--lg" type="submit">
        {t.create}
      </button>
    </form>
  );
}
