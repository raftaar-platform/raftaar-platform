import Link from "next/link";
import { type CodSummary, shortDate, signedRs } from "../../lib/seller/cod-summary";
import { COD_TEXT } from "../../lib/seller/cod-text";

import { Banner } from "../ui/Feedback";
import { rs } from "../../lib/shared/format";

const STAGE_TONE = {
  waiting_cash: "neutral",
  disputed: "danger",
  ready: "progress",
  in_payout: "warning",
  paid: "success",
} as const;
const PAYOUT_TONE = {
  DRAFT: "neutral",
  APPROVED: "progress",
  PAID: "success",
  CANCELLED: "danger",
} as const;

function Stat({
  label,
  value,
  note,
  brand,
}: {
  label: string;
  value: string;
  note?: string;
  brand?: boolean;
}) {
  return (
    <div className={`rx-stat${brand ? " rx-stat--brand" : ""}`}>
      <div className="rx-stat__label">{label}</div>
      <div className="rx-stat__value rx-ltr">{value}</div>
      {note ? <div className="rx-stat__note">{note}</div> : null}
    </div>
  );
}

/** Seller COD and payouts (T-109): totals, how it works, parcel-by-parcel money, payout history. */
export function CodPayouts({
  data,
  lang,
}: {
  readonly data: CodSummary;
  readonly lang: "en" | "ur";
}) {
  const t = COD_TEXT[lang];
  return (
    <div className="rx-settings">
      {data.paused ? (
        <Banner tone="warning">
          {t.paused} <Link href={`/seller/settings?lang=${lang}`}>{t.settings}</Link>
        </Banner>
      ) : null}

      <div className="rx-grid" style={{ ["--rx-min" as string]: "200px" }}>
        <Stat label={t.owed} value={signedRs(data.owedMinor, rs)} note={t.owedNote} brand />
        <Stat label={t.ready} value={signedRs(data.readyMinor, rs)} note={t.readyNote} />
        <Stat label={t.inPayout} value={rs(data.inPayoutMinor)} />
        <Stat label={t.paid} value={rs(data.paidMinor)} />
      </div>

      <details className="rx-card rx-cod__how">
        <summary className="rx-h3">{t.how}</summary>
        <ul>
          {t.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>

      <section className="rx-card" aria-labelledby="cod-payouts-h">
        <h2 id="cod-payouts-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.payouts}
        </h2>
        {data.payouts.length === 0 ? (
          <p className="rx-field__hint">{t.nonePayouts}</p>
        ) : (
          <div className="rx-table-wrap">
            <table className="rx-table">
              <thead>
                <tr>
                  <th scope="col">{t.pcols.date}</th>
                  <th scope="col" style={{ textAlign: "end" }}>
                    {t.pcols.amount}
                  </th>
                  <th scope="col">{t.pcols.parcels}</th>
                  <th scope="col">{t.pcols.status}</th>
                  <th scope="col">{t.pcols.txn}</th>
                </tr>
              </thead>
              <tbody>
                {data.payouts.map((p) => (
                  <tr key={p.id}>
                    <td data-label={t.pcols.date}>{shortDate(p.paidAt ?? p.createdAt, lang)}</td>
                    <td data-label={t.pcols.amount} className="rx-ltr" style={{ textAlign: "end" }}>
                      {rs(p.amountMinor)}
                    </td>
                    <td data-label={t.pcols.parcels} className="rx-ltr">
                      {p.parcels}
                    </td>
                    <td data-label={t.pcols.status}>
                      <span className={`rx-chip rx-chip--${PAYOUT_TONE[p.status]}`}>
                        {t.status[p.status]}
                      </span>
                    </td>
                    <td data-label={t.pcols.txn} className="rx-ltr rx-break">
                      {p.bankTxn ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rx-card" aria-labelledby="cod-parcels-h">
        <h2 id="cod-parcels-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.parcels}
        </h2>
        {data.parcels.length === 0 ? (
          <p className="rx-field__hint">{t.none}</p>
        ) : (
          <div className="rx-table-wrap">
            <table className="rx-table">
              <thead>
                <tr>
                  <th scope="col">{t.cols.awb}</th>
                  <th scope="col">{t.cols.date}</th>
                  <th scope="col" style={{ textAlign: "end" }}>
                    {t.cols.cod}
                  </th>
                  <th scope="col" style={{ textAlign: "end" }}>
                    {t.cols.net}
                  </th>
                  <th scope="col">{t.cols.stage}</th>
                </tr>
              </thead>
              <tbody>
                {data.parcels.map((p) => (
                  <tr key={p.awb}>
                    <td data-label={t.cols.awb}>
                      <Link href={`/track?awb=${p.awb}&lang=${lang}`} className="rx-ltr">
                        {p.awb}
                      </Link>
                      {p.returned ? <span className="rx-plist__tag">{t.returned}</span> : null}
                    </td>
                    <td data-label={t.cols.date}>{shortDate(p.deliveredAt, lang)}</td>
                    <td data-label={t.cols.cod} className="rx-ltr" style={{ textAlign: "end" }}>
                      {p.codMinor ? rs(p.codMinor) : "—"}
                    </td>
                    <td
                      data-label={t.cols.net}
                      className={`rx-ltr${p.netMinor < 0 ? " rx-cod__minus" : ""}`}
                      style={{ textAlign: "end" }}
                    >
                      {signedRs(p.netMinor, rs)}
                    </td>
                    <td data-label={t.cols.stage}>
                      <span className={`rx-chip rx-chip--${STAGE_TONE[p.stage]}`}>
                        {t.stage[p.stage]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
