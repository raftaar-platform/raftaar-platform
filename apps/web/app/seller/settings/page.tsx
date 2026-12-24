import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SellerNav } from "../../../components/seller/SellerNav";
import { Banner } from "../../../components/ui/Feedback";
import { Field, Input, Select } from "../../../components/ui/Field";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";
import { CONTACT, whatsapp } from "../../../lib/public/contact";
import { ONBOARDING_TEXT } from "../../../lib/seller/onboarding-text";

import { isSettingsError, parseSettings, toLocalMobile } from "../../../lib/staff/settings-data";
import { SETTINGS_TEXT } from "../../../lib/staff/settings-text";
import { supabaseServer } from "../../../lib/supabase/server";
import { changePayout, savePickup } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const METHODS = ["raast", "bank_transfer", "jazzcash", "easypaisa"] as const;

/** Seller settings (T-108): shop (read-only), pickup details, payout account with safe change. */
export default async function SettingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = SETTINGS_TEXT[lang];
  const pt = ONBOARDING_TEXT[lang].payout;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.rpc("my_seller_settings");
  const s = parseSettings(data);
  if (!s || s.kycStatus !== "approved") redirect(`/seller/onboarding?lang=${lang}`);

  const err = one(sp.error);
  const ok = one(sp.ok);
  const other = lang === "ur" ? "en" : "ur";
  const hidden = <input type="hidden" name="lang" value={lang} />;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="settings" />
          <div className="rx-dash__main rx-settings">
            <div className="rx-book__head">
              <h1 className="rx-h2" style={{ margin: 0 }}>
                {t.title}
              </h1>
              <Link className="rx-langswitch" lang={other} href={`/seller/settings?lang=${other}`}>
                {BOOKING_TEXT[lang].switchTo}
              </Link>
            </div>
            <p className="rx-lead">{t.lead}</p>

            {isSettingsError(err) ? <Banner tone="danger">{t.errors[err]}</Banner> : null}
            {ok === "pickup" || ok === "payout" ? <Banner tone="success">{t.ok[ok]}</Banner> : null}
            {s.payoutPaused ? <Banner tone="warning">{t.paused}</Banner> : null}

            <section className="rx-card" aria-labelledby="shop-h">
              <h2 id="shop-h" className="rx-h3" style={{ marginTop: 0 }}>
                {t.shop}
              </h2>
              <dl className="rx-settings__facts">
                <dt>{t.name}</dt>
                <dd>{s.businessName}</dd>
                <dt>{t.city}</dt>
                <dd>{s.city}</dd>
                <dt>{t.ref}</dt>
                <dd className="rx-ltr">{s.ref}</dd>
                <dt>{t.tier}</dt>
                <dd className="rx-ltr">{s.riskTier ?? "—"}</dd>
                <dt>{t.codLimit}</dt>
                <dd className="rx-ltr">{rs(s.codLimitMinor)}</dd>
              </dl>
              <p className="rx-field__hint">{t.lockedNote}</p>
            </section>

            <section className="rx-card" aria-labelledby="pickup-h">
              <h2 id="pickup-h" className="rx-h3" style={{ marginTop: 0 }}>
                {t.pickup}
              </h2>
              <form action={savePickup} className="rx-kyc__form">
                {hidden}
                <Field id="address" label={t.address}>
                  <Input
                    id="address"
                    defaultValue={s.pickupAddress}
                    minLength={5}
                    maxLength={500}
                    required
                  />
                </Field>
                <Field id="phone" label={t.phone} hint={t.phoneHint}>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    defaultValue={toLocalMobile(s.phone)}
                    required
                  />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.savePickup}
                </button>
              </form>
            </section>

            <section className="rx-card" aria-labelledby="payout-h">
              <h2 id="payout-h" className="rx-h3" style={{ marginTop: 0 }}>
                {t.payout}
              </h2>
              {s.payout ? (
                <p>
                  {t.current}:{" "}
                  {pt.methods[s.payout.method as keyof typeof pt.methods] ?? s.payout.method} ·{" "}
                  {s.payout.title} <span className="rx-ltr">••••{s.payout.last4}</span>{" "}
                  <span className={`rx-chip rx-chip--${s.payout.verified ? "success" : "warning"}`}>
                    {s.payout.verified ? t.verified : t.pending}
                  </span>
                </p>
              ) : null}
              <details className="rx-settings__change">
                <summary className="rx-btn rx-btn--secondary">{t.change}</summary>
                <p className="rx-field__hint">{t.changeWarn}</p>
                <form action={changePayout} className="rx-kyc__form">
                  {hidden}
                  <Field id="method" label={pt.method}>
                    <Select
                      id="method"
                      defaultValue="raast"
                      options={METHODS.map((m) => ({ value: m, label: pt.methods[m] }))}
                    />
                  </Field>
                  <Field id="title" label={pt.accountTitle}>
                    <Input id="title" maxLength={120} required />
                  </Field>
                  <Field id="bank" label={pt.bank}>
                    <Input id="bank" maxLength={80} />
                  </Field>
                  <Field id="number" label={pt.number} hint={pt.numberHint}>
                    <Input id="number" autoComplete="off" maxLength={34} required />
                  </Field>
                  <button type="submit" className="rx-btn rx-btn--primary">
                    {pt.save}
                  </button>
                </form>
              </details>
            </section>

            <section className="rx-card" style={{ marginTop: 16 }}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {lang === "ur" ? "اپنی ویب سائٹ سے بکنگ (API)" : "Book from your own system (API)"}
              </h2>
              <p>
                {lang === "ur"
                  ? "اپنی ویب سائٹ یا شاپ سافٹ ویئر سے براہ راست پارسل بک کریں۔"
                  : "Book parcels straight from your website or shop software."}{" "}
                <Link href="/seller/api">{lang === "ur" ? "API کیز" : "API keys"} →</Link>
              </p>
            </section>

            <p className="rx-field__hint">
              {t.help}{" "}
              <a
                href={whatsapp("Assalam-o-Alaikum, I need help with my seller settings.")}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp <span className="rx-ltr">{CONTACT.phoneDisplay}</span>
              </a>
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
