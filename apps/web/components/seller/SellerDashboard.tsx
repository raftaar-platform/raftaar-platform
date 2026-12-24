import Link from "next/link";
import type { ReactNode } from "react";
import { type SellerDashboardData } from "../../lib/seller/seller-dashboard";
import { SELLER_TEXT } from "../../lib/seller/seller-text";
import { DataTable } from "../ui/DataTable";
import { SellerNav } from "./SellerNav";
import { Banner } from "../ui/Feedback";
import { StatusChip } from "../ui/StatusChip";
import { rs } from "../../lib/shared/format";

interface Props {
  readonly data: SellerDashboardData;
  readonly lang: "en" | "ur";
  readonly isSeller: boolean;
  readonly sample?: boolean;
  readonly langHref: string;
  readonly footer?: ReactNode;
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "brand";
}) {
  return (
    <div className={`rx-stat ${tone === "brand" ? "rx-stat--brand" : ""}`}>
      <div className="rx-stat__label">{label}</div>
      <div className="rx-stat__value rx-ltr">{value}</div>
      <div className="rx-stat__note">{note}</div>
    </div>
  );
}

/** One-tap jobs a seller does every day (T-515). */
function QuickActions({ lang }: { readonly lang: "en" | "ur" }) {
  const ur = lang === "ur";
  const items: [string, string, string][] = [
    [`/seller/book/bulk?lang=${lang}`, "📑", ur ? "اکٹھے بک کریں (فائل)" : "Book many (file)"],
    [`/seller/parcels?lang=${lang}`, "🔎", ur ? "تمام پارسل" : "All parcels"],
    [`/seller/payouts?lang=${lang}`, "💵", ur ? "ادائیگیاں اور COD" : "Payouts and COD"],
    ["/seller/fulfilment", "🏬", ur ? "ہب پر اسٹاک" : "Stock at our hubs"],
    [`/seller/rewards?lang=${lang}`, "⭐", ur ? "انعامات اور پوائنٹس" : "Rewards and points"],
    [
      "/seller/refer",
      "🤝",
      ur ? "سیلر کو دعوت، Rs 1,000 کمائیں" : "Invite a seller, earn Rs 1,000",
    ],
  ];
  return (
    <nav className="rx-qa" aria-label={ur ? "فوری کام" : "Quick actions"}>
      {items.map(([href, icon, label]) => (
        <Link key={href} href={href} className="rx-qa__item">
          <span className="rx-qa__icon" aria-hidden="true">
            {icon}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Delivered share of finished parcels this week, or null when there are none yet. */
export function successRate(delivered: number, returned: number): number | null {
  const done = delivered + returned;
  return done > 0 ? Math.round((delivered / done) * 100) : null;
}

/** Seller home (T-092), ported from the approved Seller artboard. Pure: all data comes in props. */
export function SellerDashboard({ data, lang, isSeller, sample = false, langHref, footer }: Props) {
  const t = SELLER_TEXT[lang];
  const [h1, h2, h3, h4, h5] = t.cols;
  const due = data.nextPayout
    ? new Date(data.nextPayout.dueBy).toLocaleDateString(lang === "ur" ? "ur-PK" : "en-PK", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : null;

  return (
    <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
      <SellerNav lang={lang} active="" />

      <div className="rx-dash__main">
        <header className="rx-dash__head">
          <div>
            <div className="rx-dash__hello">{t.hello}</div>
            <h1 className="rx-h2" style={{ margin: 0 }}>
              {data.shopName}
              {sample ? (
                <span className="rx-chip rx-chip--neutral" style={{ marginInlineStart: 12 }}>
                  {t.sample}
                </span>
              ) : null}
            </h1>
          </div>
          <div className="rx-pills">
            <Link href={langHref} className="rx-btn rx-btn--ghost">
              {t.lang}
            </Link>
            {isSeller ? (
              <Link href={`/seller/book?lang=${lang}`} className="rx-btn rx-btn--brand">
                {t.book}
              </Link>
            ) : null}
          </div>
        </header>

        {!isSeller ? <Banner tone="info">{t.pending}</Banner> : null}
        {isSeller && data.openComplaints > 0 ? (
          <Banner tone="warning">
            <strong>{t.complaint(data.openComplaints)}</strong> {t.complaintNote}
          </Banner>
        ) : null}

        {isSeller ? (
          <>
            <QuickActions lang={lang} />
            <div className="rx-grid" style={{ ["--rx-min" as string]: "200px" }}>
              <Stat
                label={t.inTransit}
                value={String(data.inTransit)}
                note={t.outNow(data.outForDelivery)}
              />
              <Stat
                label={t.delivered}
                value={String(data.deliveredThisWeek)}
                note={`${t.returned(data.returnedThisWeek)}${
                  successRate(data.deliveredThisWeek, data.returnedThisWeek) === null
                    ? ""
                    : ` · ${successRate(data.deliveredThisWeek, data.returnedThisWeek)}% ${lang === "ur" ? "کامیاب" : "success"}`
                }`}
              />
              <Stat label={t.toBePaid} value={rs(data.toBePaidMinor)} note={t.afterFees} />
              <Stat
                tone="brand"
                label={t.nextPayout}
                value={data.nextPayout ? rs(data.nextPayout.amountMinor) : "—"}
                note={
                  data.nextPayout
                    ? `${due}${data.nextPayout.accountLast4 ? " · " + t.toAccount(data.nextPayout.accountLast4) : ""}`
                    : t.noPayout
                }
              />
            </div>

            {data.lastPaid ? (
              <p className="rx-dash__note">{t.lastPaid(rs(data.lastPaid.amountMinor))}</p>
            ) : null}

            <section aria-labelledby="recent-title">
              <h2 id="recent-title" className="rx-card__title">
                {t.recent}
              </h2>
              {data.recent.length === 0 ? (
                <div className="rx-card rx-card--muted rx-empty">
                  <strong>{t.emptyTitle}</strong>
                  <p style={{ margin: "6px 0 16px" }}>{t.emptyBody}</p>
                  <Link href={`/seller/book?lang=${lang}`} className="rx-btn rx-btn--brand">
                    {t.book}
                  </Link>
                </div>
              ) : (
                <DataTable
                  caption={t.recent}
                  rows={data.recent}
                  rowKey={(r) => r.awb}
                  columns={[
                    {
                      key: "awb",
                      label: h1,
                      render: (r) => <strong className="rx-ltr">{r.awb}</strong>,
                    },
                    { key: "buyer", label: h2, render: (r) => r.buyer },
                    { key: "city", label: h3, render: (r) => r.city },
                    {
                      key: "state",
                      label: h4,
                      render: (r) => <StatusChip state={r.state} lang={lang} />,
                    },
                    {
                      key: "cod",
                      label: h5,
                      align: "end",
                      render: (r) => (
                        <span className="rx-ltr">{r.codMinor > 0 ? rs(r.codMinor) : "—"}</span>
                      ),
                    },
                  ]}
                />
              )}
            </section>
          </>
        ) : null}
        {footer}
      </div>
    </div>
  );
}
