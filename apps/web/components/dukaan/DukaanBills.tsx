"use client";

import {
  billTotals,
  type PaymentMode,
  PAYMENT_MODES,
  returnRefund,
  toBaseQty,
} from "@raftaar/domain";
import { useMemo, useState } from "react";
import { nextBillNo } from "../../lib/dukaan/bill-no";
import {
  BILL_TEXT,
  billPlainText,
  billShareLink,
  billTime,
  qtyText,
  rupees,
} from "../../lib/dukaan/bills";
import {
  type BillLinePayload,
  type DukaanEvent,
  rupeesToMinor,
  type ShopBill,
  type ShopItem,
} from "../../lib/dukaan/dukaan-events";
import { DUKAAN_TEXT, type DukaanLang } from "../../lib/dukaan/dukaan-text";
import { Banner } from "../ui/Feedback";
import "../../app/dukaan/bills.css";

type View =
  | { kind: "list" }
  | { kind: "new" }
  | { kind: "bill"; id: string }
  | { kind: "return"; id: string };

const itemName = (lang: DukaanLang, i: { name_ur: string | null; name_en: string | null }) =>
  (lang === "ur" ? i.name_ur : i.name_en) ?? i.name_ur ?? i.name_en ?? "";

/** Bills (T-571): list, new bill, bill view with print and WhatsApp, and returns. Works offline. */
export function DukaanBills({
  lang,
  shopId,
  shopName,
  items,
  bills,
  onSend,
}: {
  readonly lang: DukaanLang;
  readonly shopId: string;
  readonly shopName: string;
  readonly items: readonly ShopItem[];
  readonly bills: readonly ShopBill[];
  readonly onSend: (e: DukaanEvent) => Promise<void>;
}) {
  const t = DUKAAN_TEXT[lang];
  const [view, setView] = useState<View>({ kind: "list" });
  const [note, setNote] = useState<string | null>(null);
  const byId = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);

  if (view.kind === "new")
    return (
      <NewBill
        lang={lang}
        items={items}
        onCancel={() => setView({ kind: "list" })}
        onSave={async (e) => {
          await onSend(e);
          setNote(t.billSaved);
          setView({ kind: "bill", id: e.event_type === "bill_created" ? e.payload.bill_id : "" });
        }}
        shopId={shopId}
      />
    );
  const open = view.kind === "bill" || view.kind === "return" ? byId.get(view.id) : undefined;
  if (view.kind === "return" && open)
    return (
      <ReturnForm
        lang={lang}
        bill={open}
        shopId={shopId}
        onCancel={() => setView({ kind: "bill", id: open.id })}
        onSave={async (e) => {
          await onSend(e);
          setView({ kind: "bill", id: e.event_type === "bill_returned" ? e.payload.bill_id : "" });
        }}
      />
    );
  if (view.kind === "bill" && open)
    return (
      <BillView
        lang={lang}
        shopName={shopName}
        bill={open}
        original={open.original_bill_id ? byId.get(open.original_bill_id) : undefined}
        note={note}
        onBack={() => {
          setNote(null);
          setView({ kind: "list" });
        }}
        onReturn={() => setView({ kind: "return", id: open.id })}
      />
    );

  return (
    <section className="rx-dukaan__bills">
      <button
        className="rx-btn rx-btn--primary rx-btn--lg rx-dukaan__wide"
        type="button"
        onClick={() => setView({ kind: "new" })}
      >
        + {t.newBill}
      </button>
      {bills.length === 0 ? (
        <p className="rx-dukaan__empty">{t.noBills}</p>
      ) : (
        <ul className="rx-dukaan__list">
          {bills.map((b) => (
            <li key={b.id} className="rx-dukaan__item">
              <button
                type="button"
                className="rx-dukaan__row"
                onClick={() => setView({ kind: "bill", id: b.id })}
              >
                <span className="rx-dukaan__name">
                  <strong>
                    {b.kind === "sale" ? BILL_TEXT[lang].sale : BILL_TEXT[lang].ret}{" "}
                    <bdi dir="ltr">{b.bill_no}</bdi>
                  </strong>
                  <small className="rx-muted">
                    <bdi dir="ltr">{billTime(b.client_created_at)}</bdi>
                    {b.customer_name ? ` · ${b.customer_name}` : ""}
                  </small>
                </span>
                <span className="rx-dukaan__stock">
                  <bdi dir="ltr">
                    {b.kind === "return" ? "−" : ""}
                    {rupees(b.total_minor)}
                  </bdi>
                  {b.pending ? (
                    <span className="rx-chip rx-chip--warning">{t.pendingBill}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Draft {
  readonly key: string;
  readonly item: ShopItem;
  readonly qty: number;
  readonly priceMinor: number;
  readonly discountMinor: number;
}

function NewBill({
  lang,
  shopId,
  items,
  onSave,
  onCancel,
}: {
  readonly lang: DukaanLang;
  readonly shopId: string;
  readonly items: readonly ShopItem[];
  readonly onSave: (e: DukaanEvent) => Promise<void>;
  readonly onCancel: () => void;
}) {
  const t = DUKAAN_TEXT[lang];
  const [lines, setLines] = useState<Draft[]>([]);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<ShopItem | null>(null);
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [disc, setDisc] = useState("");
  const [billDisc, setBillDisc] = useState("");
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items.slice(0, 8);
    return items
      .filter((i) =>
        [i.name_ur, i.name_en, i.barcode].some((v) => (v ?? "").toLowerCase().includes(s)),
      )
      .slice(0, 8);
  }, [items, q]);

  const bdRaw = rupeesToMinor(billDisc);
  const totals = billTotals(
    lines.map((l) => ({
      qty: l.qty,
      unitPriceMinor: l.priceMinor,
      discountMinor: l.discountMinor,
    })),
    bdRaw === undefined ? -1 : (bdRaw ?? 0),
  );

  function choose(i: ShopItem) {
    setPick(i);
    setQty("1");
    setPrice(i.sell_price_minor === null ? "" : String(i.sell_price_minor / 100));
    setDisc("");
  }

  function addLine() {
    if (!pick) return;
    const base = toBaseQty(Number(qty.replace(",", ".")), "base", pick.unit);
    const p = rupeesToMinor(price);
    const d = rupeesToMinor(disc);
    if (base === null || p === undefined || p === null || d === undefined) return setErr(t.bad);
    const one = billTotals([{ qty: base, unitPriceMinor: p, discountMinor: d ?? 0 }]);
    if (typeof one === "string") return setErr(t.badBill);
    setErr(null);
    setLines((ls) => [
      ...ls,
      { key: crypto.randomUUID(), item: pick, qty: base, priceMinor: p, discountMinor: d ?? 0 },
    ]);
    setPick(null);
    setQ("");
  }

  async function save() {
    if (!lines.length) return setErr(t.noLines);
    if (typeof totals === "string") return setErr(t.badBill);
    let ph = phone.replace(/[\s-]/g, "");
    if (/^03\d{9}$/.test(ph)) ph = `+92${ph.slice(1)}`;
    if (ph && !/^\+92\d{10}$/.test(ph)) return setErr(t.bad);
    const payloadLines: BillLinePayload[] = lines.map((l) => ({
      line_id: l.key,
      item_id: l.item.id,
      variant_id: null,
      name: itemName(lang, l.item).slice(0, 80),
      qty: l.qty,
      unit_price_minor: l.priceMinor,
      discount_minor: l.discountMinor,
    }));
    await onSave({
      client_event_id: crypto.randomUUID(),
      event_type: "bill_created",
      client_created_at: new Date().toISOString(),
      payload: {
        bill_id: crypto.randomUUID(),
        bill_no: nextBillNo(shopId),
        payment_mode: mode,
        customer_name: name.trim().slice(0, 80) || null,
        customer_phone: ph || null,
        subtotal_minor: totals.subtotalMinor,
        discount_minor: totals.discountMinor,
        total_minor: totals.totalMinor,
        lines: payloadLines,
      },
    });
  }

  return (
    <section className="rx-card rx-dukaan__add">
      <h2 className="rx-h3">{t.newBill}</h2>
      {err ? <Banner tone="warning">{err}</Banner> : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.pickItem}</span>
        <input
          className="rx-input"
          type="search"
          placeholder={t.search}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPick(null);
          }}
        />
      </label>
      {pick ? (
        <div className="rx-dukaan__move rx-dukaan__pick">
          <strong>{itemName(lang, pick)}</strong>
          <div className="rx-dukaan__qty">
            <label className="rx-field">
              <span className="rx-field__label">
                {t.qty} ({t.units[pick.unit]})
              </span>
              <input
                className="rx-input rx-ltr"
                inputMode="decimal"
                dir="ltr"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.unitPrice}</span>
              <input
                className="rx-input rx-ltr"
                inputMode="decimal"
                dir="ltr"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          </div>
          <label className="rx-field">
            <span className="rx-field__label">{t.lineDiscount}</span>
            <input
              className="rx-input rx-ltr"
              inputMode="decimal"
              dir="ltr"
              value={disc}
              onChange={(e) => setDisc(e.target.value)}
            />
          </label>
          <button className="rx-btn rx-btn--primary" type="button" onClick={addLine}>
            {t.addLine}
          </button>
        </div>
      ) : (
        <ul className="rx-dukaan__picks">
          {matches.map((i) => (
            <li key={i.id}>
              <button type="button" className="rx-btn rx-btn--secondary" onClick={() => choose(i)}>
                {itemName(lang, i)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {lines.length ? (
        <ul className="rx-dukaan__lines">
          {lines.map((l, i) => (
            <li key={l.key}>
              <span>
                {itemName(lang, l.item)}
                <br />
                <small className="rx-muted">
                  <bdi dir="ltr" style={{ whiteSpace: "nowrap" }}>
                    {qtyText(l.qty)} × {rupees(l.priceMinor)}
                  </bdi>
                </small>
              </span>
              <span className="rx-dukaan__linesum">
                <bdi dir="ltr">
                  {typeof totals === "string" ? "—" : rupees(totals.lineAmounts[i] ?? 0)}
                </bdi>
                <button
                  type="button"
                  className="rx-btn rx-btn--secondary rx-btn--sm"
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                >
                  {t.remove}
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.billDiscount}</span>
        <input
          className="rx-input rx-ltr"
          inputMode="decimal"
          dir="ltr"
          value={billDisc}
          onChange={(e) => setBillDisc(e.target.value)}
        />
      </label>
      <fieldset className="rx-field">
        <legend className="rx-field__label">{t.payment}</legend>
        <div className="rx-dukaan__tabs" role="group">
          {PAYMENT_MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={`rx-btn ${mode === m ? "rx-btn--primary" : "rx-btn--secondary"}`}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "cash" ? BILL_TEXT[lang].cash : BILL_TEXT[lang].wallet}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="rx-field">
        <span className="rx-field__label">{t.customerName}</span>
        <input
          className="rx-input"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.customerPhone}</span>
        <input
          className="rx-input rx-ltr"
          inputMode="tel"
          dir="ltr"
          placeholder="03001234567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>
      {typeof totals !== "string" ? (
        <dl className="rx-dukaan__sums">
          <dt>{BILL_TEXT[lang].subtotal}</dt>
          <dd>
            <bdi dir="ltr">{rupees(totals.subtotalMinor)}</bdi>
          </dd>
          {totals.discountMinor ? (
            <>
              <dt>{BILL_TEXT[lang].discount}</dt>
              <dd>
                <bdi dir="ltr">−{rupees(totals.discountMinor)}</bdi>
              </dd>
            </>
          ) : null}
          <dt>
            <strong>{BILL_TEXT[lang].total}</strong>
          </dt>
          <dd>
            <strong>
              <bdi dir="ltr">{rupees(totals.totalMinor)}</bdi>
            </strong>
          </dd>
        </dl>
      ) : null}
      <div className="rx-dukaan__tabs">
        <button
          className="rx-btn rx-btn--primary rx-btn--lg"
          type="button"
          onClick={() => void save()}
        >
          {t.saveBill}
        </button>
        <button className="rx-btn rx-btn--secondary rx-btn--lg" type="button" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </section>
  );
}

/** Print the bill on a 58 or 80 mm thermal roll through the phone's print/share sheet. */
function printBill(width: 58 | 80) {
  const style = document.createElement("style");
  style.textContent = `@page { size: ${width}mm auto; margin: 0; }`;
  document.head.appendChild(style);
  document.body.dataset.billWidth = String(width);
  const done = () => {
    style.remove();
    delete document.body.dataset.billWidth;
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

function BillView({
  lang,
  shopName,
  bill,
  original,
  note,
  onBack,
  onReturn,
}: {
  readonly lang: DukaanLang;
  readonly shopName: string;
  readonly bill: ShopBill;
  readonly original: ShopBill | undefined;
  readonly note: string | null;
  readonly onBack: () => void;
  readonly onReturn: () => void;
}) {
  const t = DUKAAN_TEXT[lang];
  const b = BILL_TEXT[lang];
  const text = billPlainText(lang, shopName, bill, original?.bill_no);
  const canReturn = bill.kind === "sale" && bill.lines.some((l) => l.returned_qty < l.qty);
  return (
    <section className="rx-dukaan__billview">
      {note ? (
        <p className="rx-field__hint" role="status">
          {note}
        </p>
      ) : null}
      <article className="rx-bill-print" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <h2>{shopName}</h2>
        <p>
          {bill.kind === "sale" ? b.sale : b.ret} <bdi dir="ltr">{bill.bill_no}</bdi>
          {original ? (
            <>
              {" "}
              ({b.of} <bdi dir="ltr">{original.bill_no}</bdi>)
            </>
          ) : null}
        </p>
        <p>
          {b.date}: <bdi dir="ltr">{billTime(bill.client_created_at)}</bdi>
        </p>
        {bill.customer_name ? (
          <p>
            {b.customer}: {bill.customer_name}
          </p>
        ) : null}
        <table>
          <tbody>
            {bill.lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.name}
                  <br />
                  <small>
                    <bdi dir="ltr">
                      {qtyText(l.qty)} × {rupees(l.unit_price_minor)}
                      {l.discount_minor ? ` −${rupees(l.discount_minor)}` : ""}
                    </bdi>
                  </small>
                </td>
                <td className="rx-bill-print__amt">
                  <bdi dir="ltr">{rupees(l.amount_minor)}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {bill.kind === "sale" ? (
          <dl>
            <dt>{b.subtotal}</dt>
            <dd>
              <bdi dir="ltr">{rupees(bill.subtotal_minor)}</bdi>
            </dd>
            {bill.discount_minor ? (
              <>
                <dt>{b.discount}</dt>
                <dd>
                  <bdi dir="ltr">−{rupees(bill.discount_minor)}</bdi>
                </dd>
              </>
            ) : null}
            <dt>
              <strong>{b.total}</strong>
            </dt>
            <dd>
              <strong>
                <bdi dir="ltr">{rupees(bill.total_minor)}</bdi>
              </strong>
            </dd>
            <dt>{t.payment}</dt>
            <dd>{bill.payment_mode === "wallet" ? b.wallet : b.cash}</dd>
          </dl>
        ) : (
          <dl>
            <dt>
              <strong>{b.refund}</strong>
            </dt>
            <dd>
              <strong>
                <bdi dir="ltr">{rupees(bill.total_minor)}</bdi>
              </strong>
            </dd>
          </dl>
        )}
        <p className="rx-bill-print__foot">{b.notFbr}</p>
        <p className="rx-bill-print__foot">{b.thanks}</p>
      </article>
      <div className="rx-dukaan__actions">
        <button className="rx-btn rx-btn--secondary" type="button" onClick={() => printBill(58)}>
          {t.print58}
        </button>
        <button className="rx-btn rx-btn--secondary" type="button" onClick={() => printBill(80)}>
          {t.print80}
        </button>
        <a
          className="rx-btn rx-btn--primary"
          href={billShareLink(text, bill.customer_phone)}
          target="_blank"
          rel="noreferrer"
        >
          {t.whatsapp}
        </a>
        {canReturn ? (
          <button className="rx-btn rx-btn--secondary" type="button" onClick={onReturn}>
            {t.returnItems}
          </button>
        ) : null}
        <button className="rx-btn rx-btn--secondary" type="button" onClick={onBack}>
          {t.back}
        </button>
      </div>
    </section>
  );
}

function ReturnForm({
  lang,
  bill,
  shopId,
  onSave,
  onCancel,
}: {
  readonly lang: DukaanLang;
  readonly bill: ShopBill;
  readonly shopId: string;
  readonly onSave: (e: DukaanEvent) => Promise<void>;
  readonly onCancel: () => void;
}) {
  const t = DUKAAN_TEXT[lang];
  const [qty, setQty] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const open = bill.lines.filter((l) => l.returned_qty < l.qty);

  const refunds = open.flatMap((l) => {
    const v = qty[l.id]?.trim();
    if (!v) return [];
    const q = Number(v.replace(",", "."));
    const r = returnRefund(
      {
        soldQty: l.qty,
        lineAmountMinor: l.amount_minor,
        billSubtotalMinor: bill.subtotal_minor,
        billDiscountMinor: bill.discount_minor,
        alreadyReturnedQty: l.returned_qty,
      },
      q,
    );
    return [{ line: l, qty: q, refund: r }];
  });
  const bad = refunds.some((r) => r.refund === null);
  const total = refunds.reduce((s, r) => s + (r.refund ?? 0), 0);

  async function save() {
    if (!refunds.length || bad) return setErr(refunds.length ? t.bad : t.noLines);
    await onSave({
      client_event_id: crypto.randomUUID(),
      event_type: "bill_returned",
      client_created_at: new Date().toISOString(),
      payload: {
        bill_id: crypto.randomUUID(),
        bill_no: nextBillNo(shopId),
        original_bill_id: bill.id,
        total_minor: total,
        lines: refunds.map((r) => ({
          line_id: crypto.randomUUID(),
          original_line_id: r.line.id,
          qty: r.qty,
          amount_minor: r.refund ?? 0,
        })),
      },
    });
  }

  return (
    <section className="rx-card rx-dukaan__add">
      <h2 className="rx-h3">
        {t.returnItems} · <bdi dir="ltr">{bill.bill_no}</bdi>
      </h2>
      {err ? <Banner tone="warning">{err}</Banner> : null}
      {open.length === 0 ? <p>{t.nothingToReturn}</p> : null}
      {open.map((l) => (
        <label key={l.id} className="rx-field">
          <span className="rx-field__label">
            {l.name} · {t.sold} <bdi dir="ltr">{qtyText(l.qty)}</bdi>
            {l.returned_qty ? (
              <>
                {" "}
                · {t.returned} <bdi dir="ltr">{qtyText(l.returned_qty)}</bdi>
              </>
            ) : null}
          </span>
          <input
            className="rx-input rx-ltr"
            inputMode="decimal"
            dir="ltr"
            placeholder={t.returnQty}
            aria-label={`${t.returnQty}: ${l.name}`}
            value={qty[l.id] ?? ""}
            onChange={(e) => setQty((m) => ({ ...m, [l.id]: e.target.value }))}
          />
        </label>
      ))}
      <p>
        <strong>
          {BILL_TEXT[lang].refund}: <bdi dir="ltr">{rupees(total)}</bdi>
        </strong>
      </p>
      <div className="rx-dukaan__tabs">
        <button
          className="rx-btn rx-btn--primary rx-btn--lg"
          type="button"
          onClick={() => void save()}
        >
          {t.saveReturn}
        </button>
        <button className="rx-btn rx-btn--secondary rx-btn--lg" type="button" onClick={onCancel}>
          {t.back}
        </button>
      </div>
    </section>
  );
}
