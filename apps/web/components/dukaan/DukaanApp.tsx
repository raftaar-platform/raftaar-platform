"use client";

import {
  entryUnitsFor,
  type EntryUnit,
  type MoveReason,
  type ShopUnit,
  SHOP_UNITS,
  signedQty,
  stockState,
  toBaseQty,
} from "@raftaar/domain";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { syncDukaan } from "../../app/dukaan/actions";
import { mergeBills } from "../../lib/dukaan/bills";
import {
  type DukaanEvent,
  type MyShop,
  pendingStockDelta,
  rupeesToMinor,
  type ShopBill,
  type ShopItem,
} from "../../lib/dukaan/dukaan-events";
import { DUKAAN_CHANGED, drop, queue, queued } from "../../lib/dukaan/dukaan-store";
import { DUKAAN_TEXT, type DukaanLang } from "../../lib/dukaan/dukaan-text";
import { backoffMs } from "../../lib/shared/outbox";
import { Banner } from "../ui/Feedback";
import { DukaanBills } from "./DukaanBills";

const IN_REASONS: readonly MoveReason[] = ["purchase", "opening", "sale_return", "adjustment"];
const OUT_REASONS: readonly MoveReason[] = ["sale", "damaged", "adjustment"];

function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}
function rs(minor: number | null): string {
  return minor === null
    ? "—"
    : `Rs ${(minor / 100).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

/** Shop items, stock and bills: the server's lists plus anything still waiting on the phone. */
export function DukaanApp({
  lang,
  shop,
  bills: serverBills,
}: {
  readonly lang: DukaanLang;
  readonly shop: MyShop;
  readonly bills: readonly ShopBill[];
}) {
  const t = DUKAAN_TEXT[lang];
  const router = useRouter();
  const [pending, setPending] = useState<DukaanEvent[]>([]);
  const [online, setOnline] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"items" | "bills">("items");
  const failures = useRef(0);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      setPending(await queued());
    } catch {
      setPending([]);
    }
  }, []);

  const flush = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      const batch = (await queued()).slice(0, 100);
      if (!batch.length) return;
      const r = await syncDukaan(batch);
      if (!r.ok) throw new Error("sync");
      await drop(r.outcomes.map((o) => o.client_event_id));
      const bad = r.outcomes.filter((o) => o.status === "REJECTED").length;
      setNote(bad ? t.rejected(bad) : t.sent);
      failures.current = 0;
      router.refresh();
    } catch {
      failures.current += 1;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), backoffMs(failures.current));
    } finally {
      busy.current = false;
      void reload();
    }
  }, [reload, router, t]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void reload().then(() => void flush());
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    const changed = () => void reload();
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener(DUKAAN_CHANGED, changed);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener(DUKAAN_CHANGED, changed);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush, reload]);

  const bills = useMemo(() => mergeBills(serverBills, pending), [serverBills, pending]);

  // Server list + new items, moves and bills still on the phone, so offline work shows at once.
  const items = useMemo(() => {
    const map = new Map<string, ShopItem>(shop.items.map((i) => [i.id, i]));
    for (const e of pending) {
      if (e.event_type === "item_upserted") {
        const prev = map.get(e.payload.item_id);
        map.set(e.payload.item_id, {
          ...e.payload,
          id: e.payload.item_id,
          stock: prev?.stock ?? 0,
        });
      }
    }
    const lineItem = new Map(bills.flatMap((b) => b.lines.map((l) => [l.id, l.item_id] as const)));
    for (const e of pending) {
      for (const [itemId, qty] of pendingStockDelta(e, (id) => lineItem.get(id) ?? null)) {
        const it = map.get(itemId);
        if (it) map.set(it.id, { ...it, stock: Math.round((it.stock + qty) * 1000) / 1000 });
      }
    }
    return [...map.values()].sort((a, b) =>
      (a.name_ur ?? a.name_en ?? "").localeCompare(b.name_ur ?? b.name_en ?? ""),
    );
  }, [shop.items, pending, bills]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((i) =>
      [i.name_ur, i.name_en, i.barcode].some((v) => (v ?? "").toLowerCase().includes(s)),
    );
  }, [items, q]);

  async function send(e: DukaanEvent) {
    await queue(e);
    await reload();
    void flush();
  }

  return (
    <section className="rx-dukaan__app">
      {!online ? <Banner tone="warning">{t.offline}</Banner> : null}
      {pending.length ? (
        <p className="rx-field__hint" role="status">
          {t.pending(pending.length)}
        </p>
      ) : note ? (
        <p className="rx-field__hint" role="status">
          {note}
        </p>
      ) : null}
      <div className="rx-dukaan__tabs rx-dukaan__main-tabs" role="tablist">
        {(["items", "bills"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={`rx-btn ${tab === k ? "rx-btn--primary" : "rx-btn--secondary"}`}
            onClick={() => setTab(k)}
          >
            {k === "items" ? t.tabItems : t.tabBills}
          </button>
        ))}
      </div>
      {tab === "bills" ? (
        <DukaanBills
          lang={lang}
          shopId={shop.shop.id}
          shopName={shop.shop.name}
          items={items}
          bills={bills}
          onSend={send}
        />
      ) : null}
      {tab === "items" ? (
        <>
          <div className="rx-dukaan__bar">
            <input
              className="rx-input"
              type="search"
              placeholder={t.search}
              aria-label={t.search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button
              className="rx-btn rx-btn--primary"
              type="button"
              onClick={() => setAdding((v) => !v)}
            >
              + {t.addItem}
            </button>
          </div>
          {adding ? (
            <AddItem
              lang={lang}
              owner={shop.shop.role === "owner"}
              onDone={async (events) => {
                for (const e of events) await queue(e);
                setAdding(false);
                await reload();
                void flush();
              }}
              onCancel={() => setAdding(false)}
            />
          ) : null}
          {shown.length === 0 ? (
            <p className="rx-dukaan__empty">{items.length ? t.noMatch : t.empty}</p>
          ) : (
            <ul className="rx-dukaan__list">
              {shown.map((i) => {
                const st = stockState(i.stock, i.low_stock_level);
                return (
                  <li key={i.id} className="rx-dukaan__item">
                    <button
                      type="button"
                      className="rx-dukaan__row"
                      aria-expanded={open === i.id}
                      onClick={() => setOpen(open === i.id ? null : i.id)}
                    >
                      <span className="rx-dukaan__name">
                        <strong>
                          {(lang === "ur" ? i.name_ur : i.name_en) ?? i.name_ur ?? i.name_en}
                        </strong>
                        <small className="rx-muted">
                          {t.price}: <bdi dir="ltr">{rs(i.sell_price_minor)}</bdi>
                        </small>
                      </span>
                      <span className="rx-dukaan__stock">
                        <span>
                          <bdi dir="ltr">{fmtQty(i.stock)}</bdi> {t.units[i.unit]}
                        </span>
                        {st !== "ok" ? (
                          <span
                            className={`rx-chip rx-chip--${st === "negative" ? "danger" : "warning"}`}
                          >
                            {st === "negative" ? t.negative : t.low_}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {open === i.id ? <MoveForm lang={lang} item={i} onMove={send} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}

function MoveForm({
  lang,
  item,
  onMove,
}: {
  readonly lang: DukaanLang;
  readonly item: ShopItem;
  readonly onMove: (e: DukaanEvent) => Promise<void>;
}) {
  const t = DUKAAN_TEXT[lang];
  const [dir, setDir] = useState<"in" | "out">("in");
  const [qty, setQty] = useState("");
  const [entry, setEntry] = useState<EntryUnit>("base");
  const [reason, setReason] = useState<MoveReason>("purchase");
  const [err, setErr] = useState(false);
  const units = entryUnitsFor(item.unit, item.pieces_per_carton);
  const reasons = dir === "in" ? IN_REASONS : OUT_REASONS;

  async function submit() {
    const base = toBaseQty(Number(qty.replace(",", ".")), entry, item.unit, item.pieces_per_carton);
    if (base === null) {
      setErr(true);
      return;
    }
    setErr(false);
    await onMove({
      client_event_id: crypto.randomUUID(),
      event_type: "stock_moved",
      client_created_at: new Date().toISOString(),
      payload: {
        item_id: item.id,
        variant_id: null,
        qty: signedQty(reason, base, dir === "out"),
        reason,
        note: null,
      },
    });
    setQty("");
  }

  return (
    <div className="rx-dukaan__move">
      <div className="rx-dukaan__tabs" role="group">
        {(["in", "out"] as const).map((d) => (
          <button
            key={d}
            type="button"
            className={`rx-btn ${dir === d ? "rx-btn--primary" : "rx-btn--secondary"}`}
            aria-pressed={dir === d}
            onClick={() => {
              setDir(d);
              setReason(d === "in" ? "purchase" : "sale");
            }}
          >
            {d === "in" ? t.stockIn : t.stockOut}
          </button>
        ))}
      </div>
      <div className="rx-dukaan__qty">
        <label className="rx-field">
          <span className="rx-field__label">{t.qty}</span>
          <input
            className="rx-input rx-ltr"
            inputMode="decimal"
            dir="ltr"
            value={qty}
            aria-invalid={err}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
        <label className="rx-field">
          <span className="rx-field__label">{t.unit}</span>
          <select
            className="rx-input"
            value={entry}
            onChange={(e) => setEntry(e.target.value as EntryUnit)}
          >
            {units.map((u) => (
              <option key={u} value={u}>
                {u === "base" ? t.units[item.unit] : t.entry[u]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {err ? <p className="rx-field__hint rx-field__hint--error">{t.bad}</p> : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.reason}</span>
        <select
          className="rx-input"
          value={reason}
          onChange={(e) => setReason(e.target.value as MoveReason)}
        >
          {reasons.map((r) => (
            <option key={r} value={r}>
              {t.reasons[r]}
            </option>
          ))}
        </select>
      </label>
      <button
        className="rx-btn rx-btn--primary rx-btn--lg"
        type="button"
        onClick={() => void submit()}
      >
        {t.save}
      </button>
    </div>
  );
}

function AddItem({
  lang,
  owner,
  onDone,
  onCancel,
}: {
  readonly lang: DukaanLang;
  readonly owner: boolean;
  readonly onDone: (events: DukaanEvent[]) => Promise<void>;
  readonly onCancel: () => void;
}) {
  const t = DUKAAN_TEXT[lang];
  const [unit, setUnit] = useState<ShopUnit>("piece");
  const [err, setErr] = useState<string | null>(null);

  async function submit(form: HTMLFormElement) {
    const f = new FormData(form);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const nameUr = get("name_ur");
    const nameEn = get("name_en");
    if (!nameUr && !nameEn) return setErr(t.needName);
    const sell = rupeesToMinor(get("sell"));
    const buy = rupeesToMinor(get("buy"));
    const ppc = get("ppc") ? Number(get("ppc")) : null;
    const low = get("low") ? Number(get("low")) : null;
    const opening = get("opening") ? toBaseQty(Number(get("opening")), "base", unit) : null;
    if (
      sell === undefined ||
      buy === undefined ||
      (ppc !== null && (!Number.isInteger(ppc) || ppc < 2 || ppc > 10000)) ||
      (low !== null && (!Number.isFinite(low) || low < 0)) ||
      (get("opening") && opening === null)
    )
      return setErr(t.bad);
    const id = crypto.randomUUID();
    const now = Date.now();
    const events: DukaanEvent[] = [
      {
        client_event_id: crypto.randomUUID(),
        event_type: "item_upserted",
        client_created_at: new Date(now).toISOString(),
        payload: {
          item_id: id,
          name_ur: nameUr || null,
          name_en: nameEn || null,
          unit,
          pieces_per_carton: unit === "piece" ? ppc : null,
          barcode: null,
          buy_price_minor: owner ? buy : null,
          sell_price_minor: sell,
          low_stock_level: low,
        },
      },
    ];
    if (opening)
      events.push({
        client_event_id: crypto.randomUUID(),
        event_type: "stock_moved",
        client_created_at: new Date(now + 1).toISOString(),
        payload: { item_id: id, variant_id: null, qty: opening, reason: "opening", note: null },
      });
    await onDone(events);
  }

  return (
    <form
      className="rx-card rx-dukaan__add"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      <h2 className="rx-h3">{t.addItem}</h2>
      {err ? <Banner tone="warning">{err}</Banner> : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.nameUr}</span>
        <input className="rx-input" name="name_ur" lang="ur" dir="rtl" maxLength={80} />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.nameEn}</span>
        <input className="rx-input" name="name_en" lang="en" dir="ltr" maxLength={80} />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.unit}</span>
        <select
          className="rx-input"
          value={unit}
          onChange={(e) => setUnit(e.target.value as ShopUnit)}
        >
          {SHOP_UNITS.map((u) => (
            <option key={u} value={u}>
              {t.units[u]}
            </option>
          ))}
        </select>
      </label>
      {unit === "piece" ? (
        <label className="rx-field">
          <span className="rx-field__label">{t.perCarton}</span>
          <input className="rx-input rx-ltr" name="ppc" inputMode="numeric" dir="ltr" />
        </label>
      ) : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.sell}</span>
        <input className="rx-input rx-ltr" name="sell" inputMode="decimal" dir="ltr" />
      </label>
      {owner ? (
        <label className="rx-field">
          <span className="rx-field__label">{t.buy}</span>
          <input className="rx-input rx-ltr" name="buy" inputMode="decimal" dir="ltr" />
        </label>
      ) : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.opening}</span>
        <input className="rx-input rx-ltr" name="opening" inputMode="decimal" dir="ltr" />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.low}</span>
        <input className="rx-input rx-ltr" name="low" inputMode="decimal" dir="ltr" />
      </label>
      <div className="rx-dukaan__tabs">
        <button className="rx-btn rx-btn--primary rx-btn--lg" type="submit">
          {t.save}
        </button>
        <button className="rx-btn rx-btn--secondary rx-btn--lg" type="button" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
