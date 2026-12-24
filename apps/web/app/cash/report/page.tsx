import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { DAY_TEXT, parseDayReport, reportDay } from "../../../lib/hub/day-report";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Day cash report", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pkToday = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

/** One day of cash at a hub or outlet: receipts against the books, COD hand-overs, deposits, close (T-143). */
export default async function DayReportPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = DAY_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/cash/report");
  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (Array.isArray(nodes) ? nodes : []) as { id: string; code: string }[];
  const node = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  const day = reportDay(one(sp.day), pkToday());
  const { data } = node
    ? await supabase.rpc("node_day_report", { p_node: node.id, p_day: day })
    : { data: null };
  const r = parseDayReport(data);

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p>
          <Link href={`/cash?lang=${lang}${node ? `&node=${node.id}` : ""}`}>{t.back}</Link>
        </p>
        <h1 className="rx-h2">
          {t.title}
          {r ? (
            <>
              : <span className="rx-ltr">{r.node.code}</span>
            </>
          ) : null}
        </h1>
        <form className="rx-crates__receive" method="get">
          <input type="hidden" name="lang" value={lang} />
          {node ? <input type="hidden" name="node" value={node.id} /> : null}
          <label className="rx-field">
            <span className="rx-field__label">{t.day}</span>
            <input
              className="rx-input rx-ltr"
              type="date"
              name="day"
              defaultValue={day}
              max={pkToday()}
            />
          </label>
          <button type="submit" className="rx-btn rx-btn--secondary">
            {t.show}
          </button>
        </form>
        {r ? (
          <>
            <section className="rx-card" style={{ marginTop: 16 }}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {t.receipts}
              </h2>
              <p>
                {r.receipts.count} {t.count} · {t.cash} {rs(r.receipts.cashMinor)} · {t.other}{" "}
                {rs(r.receipts.otherMinor)}
              </p>
              <p className="rx-field__hint">
                {t.ledger}: {rs(r.receipts.ledgerCashMinor)}
              </p>
              <Banner tone={r.receipts.match ? "success" : "danger"}>
                {r.receipts.match ? t.match : t.noMatch}
              </Banner>
            </section>
            <section className="rx-card" style={{ marginTop: 16 }}>
              <p>
                {t.cod}: {r.counterCod.parcels} · {rs(r.counterCod.codMinor)}
              </p>
              <p>
                {t.riders}: {r.riderDeposits.count} · {rs(r.riderDeposits.amountMinor)}
              </p>
              <p>
                {t.bank}: {r.bankDeposits.count} · {rs(r.bankDeposits.amountMinor)}
              </p>
              {r.node.partner ? (
                <p>
                  {t.commission}: {r.commission.parcels} · {rs(r.commission.amountMinor)}
                </p>
              ) : null}
              <p>
                <strong>
                  {t.now}: {rs(r.cashNowMinor)}
                </strong>
              </p>
            </section>
            <section className="rx-card" style={{ marginTop: 16 }}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {t.close}
              </h2>
              {r.close ? (
                <p>
                  {t.expected} {rs(r.close.expectedMinor)} · {t.counted} {rs(r.close.countedMinor)}{" "}
                  · {t.diff} <span className="rx-ltr">{rs(r.close.differenceMinor)}</span> ·{" "}
                  {r.close.status}
                </p>
              ) : (
                <p className="rx-field__hint">{t.noClose}</p>
              )}
            </section>
            <section className="rx-card" style={{ marginTop: 16 }}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {t.byKind}
              </h2>
              <ul>
                {r.byKind.map((k) => (
                  <li key={k.kind}>
                    <span className="rx-ltr">{k.kind}</span>: {t.in} {rs(k.inMinor)} · {t.out}{" "}
                    {rs(k.outMinor)}
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
