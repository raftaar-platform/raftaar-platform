import Link from "next/link";
import type { ReactNode } from "react";
import { rs, type SellerDashboardData } from "../../lib/seller-dashboard";
import { SELLER_TEXT } from "../../lib/seller-text";
import { DataTable } from "../ui/DataTable";
import { Banner } from "../ui/Feedback";
import { StatusChip } from "../ui/StatusChip";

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
      <nav className="rx-dash__nav" aria-label="Seller">
        {t.nav.map((label, i) => (
          <span
            key={label}
            className={`rx-dash__navitem ${i === 0 ? "is-active" : ""}`}
            aria-current={i === 0 ? "page" : undefined}
          >
            {label}
          </span>
        ))}
        <p className="rx-dash__help">{t.help}</p>
      </nav>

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
              <Link href="/seller/book" className="rx-btn rx-btn--brand">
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
            <div className="rx-grid" style={{ ["--rx-min" as string]: "200px" }}>
              <Stat
                label={t.inTransit}
                value={String(data.inTransit)}
                note={t.outNow(data.outForDelivery)}
              />
              <Stat
                label={t.delivered}
                value={String(data.deliveredThisWeek)}
                note={t.returned(data.returnedThisWeek)}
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
                  <Link href="/seller/book" className="rx-btn rx-btn--brand">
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
