import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { BidForm } from "../../../components/board/BidForm";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  BOARD_TEXT,
  type BoardView,
  isBoardToken,
  parseBoardView,
} from "../../../lib/hub/load-board";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";
import { pkTime, rs } from "../../../lib/shared/format";

// Private page for one carrier: never indexed, link never sent to other sites.
export const metadata: Metadata = {
  title: "Load board",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

async function load(token: string): Promise<BoardView | null> {
  if (!isBoardToken(token)) return null;
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("board_view", { p_token: token });
    return error ? null : parseBoardView(data);
  } catch {
    return null;
  }
}

/** A verified truck or van owner's open Raftaar loads and bids (T-306, FL-31). */
export default async function BoardPage({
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
  const t = BOARD_TEXT[lang];
  const v = await load(token);
  const suspended = v?.suspendedUntil ? pkTime(v.suspendedUntil) : null;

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
          <Link className="rx-langswitch" lang={other} href={`/b/${token}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        {!v ? (
          <Banner tone="danger">{t.notFound}</Banner>
        ) : (
          <>
            <p>
              <strong>{t.hello(v.operator)}</strong>
            </p>
            <p className="rx-muted">{t.intro}</p>
            {suspended ? <Banner tone="danger">{t.suspended(suspended)}</Banner> : null}
            {v.loads.length === 0 ? <p>{t.none}</p> : null}
            {v.loads.map((l) => (
              <section key={l.id} className="rx-card rx-crates__box" style={{ marginBottom: 16 }}>
                <dl className="rx-book__lines">
                  <dt>{t.route}</dt>
                  <dd>
                    {l.from} → {l.to}
                  </dd>
                  <dt>{t.crates}</dt>
                  <dd className="rx-ltr">{l.crates}</dd>
                  <dt>{t.pickup}</dt>
                  <dd className="rx-ltr">{pkTime(l.pickupAfter)}</dd>
                  <dt>{t.arriveBy}</dt>
                  <dd className="rx-ltr">{pkTime(l.arriveBy)}</dd>
                  <dt>{t.deadline}</dt>
                  <dd className="rx-ltr">{pkTime(l.bidDeadline)}</dd>
                  <dt>{t.ceiling}</dt>
                  <dd className="rx-ltr">{rs(l.ceilingMinor)}</dd>
                  {l.myBid ? (
                    <>
                      <dt>{t.yourBid}</dt>
                      <dd>
                        <span className="rx-ltr">
                          {rs(l.myBid.priceMinor)} · {pkTime(l.myBid.arriveEta)}
                        </span>{" "}
                        — {t.status[l.myBid.status] ?? l.myBid.status}
                      </dd>
                    </>
                  ) : null}
                </dl>
                {!suspended &&
                (!l.myBid || l.myBid.status === "SUBMITTED") &&
                new Date(l.bidDeadline).getTime() > Date.now() ? (
                  <BidForm token={token} load={l.id} lang={lang} hasBid={Boolean(l.myBid)} />
                ) : null}
              </section>
            ))}
            <p className="rx-muted" style={{ fontSize: 14 }}>
              {t.rules}
            </p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
