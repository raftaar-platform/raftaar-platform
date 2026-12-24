import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { BuyerLink } from "../../../components/buyer/BuyerLink";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  type BuyerView,
  isBuyerToken,
  type LinkError,
  linkErrorFrom,
  parseView,
} from "../../../lib/public/buyer-link";
import { BUYER_TEXT } from "../../../lib/public/buyer-link-text";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

// Private page: never indexed, and the token in the address is never sent to other sites.
export const metadata: Metadata = {
  title: "Your parcel",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

async function load(token: string): Promise<BuyerView | LinkError> {
  if (!isBuyerToken(token)) return "invalid";
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("buyer_link_view", { p_token: token });
    if (error) return linkErrorFrom(error.message);
    return parseView(data) ?? "other";
  } catch {
    return "other";
  }
}

export default async function BuyerLinkPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly token: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { token } = await params;
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = BUYER_TEXT[lang];
  const view = await load(token);
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-buyer"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end" }}>
          <Link
            href={`/c/${encodeURIComponent(token)}?lang=${lang === "ur" ? "en" : "ur"}`}
            className="rx-link"
          >
            {t.lang}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        {typeof view === "string" ? (
          <Banner tone="danger">{t.errors[view]}</Banner>
        ) : (
          <>
            {view.collectionCode ? (
              <div className="rx-collect-code" role="status">
                <p>
                  {lang === "ur"
                    ? `آپ کا پارسل ${view.collectAt ?? ""} پر وصولی کے لیے تیار ہے۔ کاؤنٹر پر یہ کوڈ بتائیں:`
                    : `Your parcel is ready to collect at ${view.collectAt ?? "the counter"}. Give this code at the counter:`}
                </p>
                <p className="rx-collect-code__code rx-ltr">{view.collectionCode}</p>
                <p className="rx-field__hint">
                  {lang === "ur"
                    ? "کوڈ صرف تب بتائیں جب پارسل آپ کے ہاتھ میں ہو۔ یہ 7 دن کارآمد ہے۔"
                    : "Give the code only when the parcel is in your hands. It works for 7 days."}
                </p>
              </div>
            ) : null}
            <BuyerLink lang={lang} token={token} view={view} />
          </>
        )}
        <p className="rx-field__hint" style={{ marginTop: 16 }}>
          {t.privacy}
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
