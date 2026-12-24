import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShopLocation } from "../../../components/seller/ShopLocation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { LOCAL_TEXT, parseLocalJob } from "../../../lib/public/local-jobs";
import { supabaseServer } from "../../../lib/supabase/server";
import { cancelRider, requestRider } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Rider now", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Shop asks for an on-demand rider in the same city (T-148, FL-29). */
export default async function SellerLocalPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = LOCAL_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("seller_id, sellers(status)")
    .eq("profile_id", user.id)
    .in("role", ["seller_owner", "seller_staff"])
    .is("revoked_at", null);
  const seller =
    ((roles ?? []) as { seller_id: string | null }[]).find((r) => r.seller_id)?.seller_id ?? null;
  if (!seller) redirect(`/seller/onboarding?lang=${lang}`);
  const [{ data: cities }, { data: jobs }] = await Promise.all([
    supabase.from("cities").select("id, name").eq("active", true).order("name"),
    supabase.from("local_jobs").select("*").order("created_at", { ascending: false }).limit(20),
  ]);
  const list = ((jobs ?? []) as Record<string, unknown>[]).map(parseLocalJob);
  const err = one(sp.e);
  const ok = one(sp.ok);
  const code = one(sp.code);
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between" }}>
          <Link href={`/seller?lang=${lang}`}>←</Link>
          <Link className="rx-langswitch" lang={other} href={`/seller/local?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-field__hint">{t.intro}</p>
        {err ? <Banner tone="danger">{t.errors[err] ?? t.errors.failed}</Banner> : null}
        {ok && code ? (
          <Banner tone="success">
            <span className="rx-ltr">{ok}</span> · {t.code(code)}
          </Banner>
        ) : null}
        <form action={requestRider} className="rx-card rx-kyc__form">
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="seller" value={seller ?? ""} />
          <select name="city" className="rx-input rx-select" required>
            {((cities ?? []) as { id: string; name: string }[]).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="rx-field">
            <span className="rx-field__label">{t.shopAddress}</span>
            <input
              className="rx-input"
              name="shop_address"
              required
              minLength={5}
              maxLength={300}
            />
          </label>
          <ShopLocation name="shop_location" label={t.shopLocation} button={t.useMine} />
          <label className="rx-field">
            <span className="rx-field__label">{t.buyerAddress}</span>
            <input
              className="rx-input"
              name="buyer_address"
              required
              minLength={5}
              maxLength={300}
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.buyerLocation}</span>
            <input className="rx-input rx-ltr" dir="ltr" name="buyer_location" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.receiver}</span>
            <input className="rx-input" name="receiver" required minLength={2} maxLength={80} />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.phone}</span>
            <input className="rx-input rx-ltr" dir="ltr" name="phone" required defaultValue="+92" />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.weight}</span>
            <input
              className="rx-input rx-ltr"
              dir="ltr"
              name="weight"
              type="number"
              min={1}
              max={10000}
              defaultValue={500}
            />
          </label>
          <button type="submit" className="rx-btn rx-btn--primary">
            {t.ask}
          </button>
        </form>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.jobs}
          </h2>
          <ul className="rx-crates__list">
            {list.map((j) => (
              <li key={j.id} className="rx-crates__crate">
                <span className="rx-ltr">{j.ref}</span> · {j.receiver} ·{" "}
                {rs(j.feeMinor + j.taxMinor)} ·{" "}
                <span className="rx-chip">{t.status[j.status] ?? j.status}</span>
                {j.status === "SEARCHING" || j.status === "ASSIGNED" ? (
                  <form action={cancelRider} style={{ display: "inline", marginInlineStart: 8 }}>
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="job" value={j.id} />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      {t.cancel}
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
