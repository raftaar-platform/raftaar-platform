import { type Receipt, receiptLabel } from "../../lib/counter/counter-booking";
import { COUNTER_BOOKING_TEXT } from "../../lib/counter/counter-booking-text";

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });

/** Payment receipt on a 100 × 150 mm page, printed with the shipping label (T-060). */
export function CounterReceipt({ r, lang }: { readonly r: Receipt; readonly lang: "en" | "ur" }) {
  const t = COUNTER_BOOKING_TEXT[lang];
  const paid =
    r.method === "cash"
      ? t.cash
      : `${r.walletProvider === "easypaisa" ? "Easypaisa" : "JazzCash"} · ${r.walletRef ?? ""}`;
  return (
    <article className="rx-label" aria-label={`${t.receipt} ${receiptLabel(r.receiptNo)}`}>
      <header className="rx-label__top">
        <strong className="rx-label__brand">RAFTAAR EXPRESS</strong>
        <span className="rx-label__service">{t.receipt}</span>
      </header>
      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: "4px 12px",
          margin: "8px 0",
          fontSize: 13,
        }}
      >
        <dt>{t.receiptNo}</dt>
        <dd style={{ margin: 0, fontWeight: 700 }}>{receiptLabel(r.receiptNo)}</dd>
        <dt>AWB</dt>
        <dd style={{ margin: 0, fontWeight: 700 }}>{r.awb}</dd>
        <dt>Date</dt>
        <dd style={{ margin: 0 }}>{when(r.paidAt)}</dd>
        <dt>Outlet</dt>
        <dd style={{ margin: 0 }}>
          {r.node} · {r.originCity}
        </dd>
        <dt>From</dt>
        <dd style={{ margin: 0 }}>
          {r.senderName} · {r.senderPhone}
        </dd>
        <dt>To</dt>
        <dd style={{ margin: 0 }}>
          {r.receiverName} · {r.destinationCity}
        </dd>
        <dt>Weight</dt>
        <dd style={{ margin: 0 }}>{(r.weightG / 1000).toFixed(2)} kg</dd>
      </dl>
      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "1fr auto",
          gap: "4px 12px",
          margin: "8px 0",
          fontSize: 14,
          borderTop: "1px solid #000",
          paddingTop: 8,
        }}
      >
        <dt>{t.delivery}</dt>
        <dd style={{ margin: 0 }}>{rs(r.deliveryMinor)}</dd>
        <dt>{t.tax}</dt>
        <dd style={{ margin: 0 }}>{rs(r.taxMinor)}</dd>
        <dt style={{ fontWeight: 800 }}>TOTAL PAID</dt>
        <dd style={{ margin: 0, fontWeight: 800, fontSize: 18 }}>{rs(r.totalMinor)}</dd>
        <dt>{t.paidBy}</dt>
        <dd style={{ margin: 0 }}>{paid}</dd>
        <dt>{t.takenBy}</dt>
        <dd style={{ margin: 0 }}>{r.takenBy}</dd>
      </dl>
      <p style={{ fontSize: 11, margin: "8px 0 0" }}>
        Prepaid. No cash to collect on delivery. Thank you for choosing Raftaar Express. Track at
        raftaarexpress.pk/track · 0317 6468573
      </p>
    </article>
  );
}
