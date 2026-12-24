import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CashDesk } from "../../components/cash/CashDesk";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { CASH_TEXT } from "../../lib/hub/cash-desk";
import { COUNTER_TEXT } from "../../lib/counter/counter-text";
import { requireStaffDevice } from "../../lib/staff/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";
import { rs } from "../../lib/shared/format";

export const metadata: Metadata = { title: "Cash", robots: { index: false } };

interface Position {
  readonly expected_minor: number;
  readonly business_date: string;
  readonly closed_today: { readonly status: string; readonly counted_minor: number } | null;
  readonly deposits_today: number;
  readonly last_deposit_on: string | null;
}

/** Close day and bank deposit for an outlet or hub (T-143 step 5, ADR 0016-0018). */
export default async function CashPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly node?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = CASH_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/cash");
  const { data } = await supabase.rpc("my_hub_nodes");
  const nodes = (Array.isArray(data) ? data : []) as { id: string; code: string; city: string }[];
  const want = typeof sp.node === "string" ? sp.node : null;
  const node = nodes.find((n) => n.id === want) ?? nodes[0] ?? null;
  const { data: pos } = node
    ? await supabase.rpc("node_cash_position", { p_node: node.id })
    : { data: null };
  const p = (pos ?? null) as Position | null;
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-counter"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <Link href={`/counter?lang=${lang}${node ? `&node=${node.id}` : ""}`}>{t.back}</Link>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/cash?lang=${other}${node ? `&node=${node.id}` : ""}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        {node ? (
          <p>
            <Link href={`/cash/report?lang=${lang}&node=${node.id}`}>
              {lang === "ur" ? "دن کی کیش رپورٹ" : "Day cash report"}
            </Link>
          </p>
        ) : null}
        {node && p ? (
          <>
            {nodes.length > 1 ? (
              <nav className="rx-counter__nodes" aria-label={t.node}>
                {nodes.map((n) => (
                  <Link
                    key={n.id}
                    href={`/cash?lang=${lang}&node=${n.id}`}
                    className={`rx-btn ${n.id === node.id ? "rx-btn--primary" : "rx-btn--secondary"}`}
                  >
                    {n.code}
                  </Link>
                ))}
              </nav>
            ) : null}
            <section className="rx-card" aria-label={t.held}>
              <p className="rx-field__hint">
                {t.node}:{" "}
                <strong className="rx-ltr" dir="ltr">
                  {node.code}
                </strong>{" "}
                · {node.city} ·{" "}
                <span className="rx-ltr" dir="ltr">
                  {p.business_date}
                </span>
              </p>
              <p>
                {t.held}:{" "}
                <strong className="rx-ltr" dir="ltr" style={{ fontSize: "1.5rem" }}>
                  {rs(p.expected_minor)}
                </strong>
              </p>
              <p>
                {t.depositedToday}:{" "}
                <span className="rx-ltr" dir="ltr">
                  {rs(p.deposits_today)}
                </span>{" "}
                · {t.lastDeposit}:{" "}
                <span className="rx-ltr" dir="ltr">
                  {p.last_deposit_on ?? t.never}
                </span>
              </p>
            </section>
            {p.closed_today ? (
              <Banner tone="success">
                {t.closedTitle}.{" "}
                {p.closed_today.status === "OVER" ? t.closedOver : t.closedBalanced}
              </Banner>
            ) : null}
            <CashDesk lang={lang} node={node.id} closed={p.closed_today !== null} />
          </>
        ) : (
          <Banner tone="warning">{COUNTER_TEXT[lang].noOutlet}</Banner>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
