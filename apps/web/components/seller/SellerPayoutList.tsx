import { SELLER_PAYOUT_TEXT, type SellerPayout } from "../../lib/seller/payouts";
import { rs } from "../../lib/shared/format";

/** Seller's payouts with bank transaction, source account and slip link (T-140). */
export function SellerPayoutList({
  lang,
  payouts,
  slipUrls,
}: {
  readonly lang: "en" | "ur";
  readonly payouts: readonly SellerPayout[];
  readonly slipUrls: Readonly<Record<string, string>>;
}) {
  const t = SELLER_PAYOUT_TEXT[lang];
  return (
    <section className="rx-card" style={{ marginTop: 16 }} aria-labelledby="sp-h">
      <h2 id="sp-h" className="rx-h3" style={{ marginTop: 0 }}>
        {t.title}
      </h2>
      {payouts.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
      <ul className="rx-crates__list">
        {payouts.map((p) => (
          <li key={p.id} className="rx-crates__crate">
            <p className="rx-crates__head">
              <strong className="rx-ltr">{rs(p.amountMinor)}</strong> ·{" "}
              <span className={`rx-chip ${p.status === "PAID" ? "rx-chip--success" : ""}`}>
                {t.status[p.status]}
              </span>
            </p>
            {p.status === "PAID" ? (
              <p className="rx-field__hint">
                {t.paid}: <span className="rx-ltr">{(p.paidAt ?? "").slice(0, 10)}</span> · {t.txn}:{" "}
                <span className="rx-ltr">{p.txn}</span> · {t.from}:{" "}
                <span className="rx-ltr">··{p.fromLast4}</span>
                {p.toLast4 ? (
                  <>
                    {" "}
                    · {t.to}: <span className="rx-ltr">··{p.toLast4}</span>
                  </>
                ) : null}
                {slipUrls[p.id] ? (
                  <>
                    {" "}
                    ·{" "}
                    <a href={slipUrls[p.id]} target="_blank" rel="noopener noreferrer">
                      {t.slip}
                    </a>
                  </>
                ) : null}
              </p>
            ) : (
              <p className="rx-field__hint">
                {t.due}: <span className="rx-ltr">{p.dueBy.slice(0, 10)}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
