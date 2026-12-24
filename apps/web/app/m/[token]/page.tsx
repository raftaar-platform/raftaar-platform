import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { HandoverConfirm } from "../../../components/hub/HandoverConfirm";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  HANDOVER_TEXT,
  isHandoverToken,
  type PartnerView,
  parsePartnerView,
} from "../../../lib/hub/handover";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

// Private page for the bus conductor: never indexed, link never sent to other sites.
export const metadata: Metadata = {
  title: "Manifest handover",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

async function load(token: string): Promise<PartnerView | null> {
  if (!isHandoverToken(token)) return null;
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("partner_manifest_view", { p_token: token });
    return error ? null : parsePartnerView(data);
  } catch {
    return null;
  }
}

/** Conductor's view of a manifest (T-133, FL-12): crates and seals, then confirm with the code. */
export default async function HandoverPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ token: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = HANDOVER_TEXT[lang];
  const v = await load(token);

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 640 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.title}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/m/${token}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        {!v ? (
          <Banner tone="danger">{t.notFound}</Banner>
        ) : (
          <section className="rx-card rx-crates__box">
            <p className="rx-crates__head">
              <strong className="rx-ltr">{v.manifest}</strong>
            </p>
            <dl className="rx-book__lines">
              <dt>{t.route}</dt>
              <dd className="rx-ltr">
                {v.from} → {v.to}
              </dd>
              <dt>{t.vehicle}</dt>
              <dd className="rx-ltr">{v.vehicle}</dd>
              <dt>{t.crates}</dt>
              <dd>{v.crates.length}</dd>
            </dl>
            <ul className="rx-info-list rx-ltr">
              {v.crates.map((c) => (
                <li key={c.code}>
                  {c.code} · {t.seal} {c.seal}
                </li>
              ))}
            </ul>
            {v.confirmedAt ? (
              <p className="rx-crates__msg is-ok">{t.done(v.conductor ?? "")}</p>
            ) : v.lockedOut ? (
              <Banner tone="danger">{t.locked}</Banner>
            ) : v.expired ? (
              <Banner tone="danger">{t.expired}</Banner>
            ) : (
              <>
                <p>{t.lead}</p>
                <HandoverConfirm token={token} lang={lang} />
              </>
            )}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
