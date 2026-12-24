"use client";

import Link from "next/link";
import { canChangeFromList } from "../../lib/booking/edit-parcel";
import { EDIT_TEXT } from "../../lib/booking/edit-parcel-text";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { cancelPickup, requestPickup } from "../../app/seller/parcels/actions";
import {
  canRequestPickup,
  dayLabel,
  type ParcelRow,
  SLOTS,
  type Slot,
} from "../../lib/booking/parcels-list";
import { PARCELS_TEXT } from "../../lib/booking/parcels-text";

import { Banner } from "../ui/Feedback";
import { StatusChip } from "../ui/StatusChip";
import { rs } from "../../lib/shared/format";

export interface PickupRow {
  readonly id: string;
  readonly ref: string;
  readonly date: string;
  readonly slot: Slot;
  readonly status: string;
  readonly count: number;
}

/**
 * The seller's parcels with a tick box on each one that can still be collected.
 * Ticked parcels → ask for pickup (day + time) or print their labels in one go.
 */
export function ParcelList({
  lang,
  rows,
  pickups,
  dates,
}: {
  readonly lang: "en" | "ur";
  readonly rows: readonly ParcelRow[];
  readonly pickups: readonly PickupRow[];
  /** Days a pickup can be asked for, worked out on the server (PKT). */
  readonly dates: readonly string[];
}) {
  const t = PARCELS_TEXT[lang];
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(dates[0] ?? "");
  const [slot, setSlot] = useState<Slot>("morning");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const selectable = useMemo(() => rows.filter(canRequestPickup).map((r) => r.awb), [rows]);
  const all = selectable.length > 0 && selectable.every((a) => picked.has(a));
  const toggle = (awb: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(awb)) n.delete(awb);
      else n.add(awb);
      return n;
    });

  const send = () =>
    start(async () => {
      const r = await requestPickup({ awbs: [...picked], date, slot, note });
      if (r.ok) {
        setMsg({ tone: "success", text: t.ok(r.ref) });
        setPicked(new Set());
        setOpen(false);
        setNote("");
        router.refresh();
      } else setMsg({ tone: "danger", text: t.errors[r.error] });
    });

  const cancel = (id: string) =>
    start(async () => {
      const r = await cancelPickup(id);
      setMsg(
        r.ok ? { tone: "success", text: t.cancelled } : { tone: "danger", text: t.errors[r.error] },
      );
      if (r.ok) router.refresh();
    });

  return (
    <div className="rx-plist">
      {msg ? (
        <div aria-live="polite">
          <Banner tone={msg.tone}>{msg.text}</Banner>
        </div>
      ) : null}

      {pickups.length ? (
        <section className="rx-card rx-plist__pickups" aria-label={t.pickups}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.pickups}
          </h2>
          <ul className="rx-plist__plist">
            {pickups.map((p) => (
              <li key={p.id}>
                <strong className="rx-ltr" dir="ltr">
                  {p.ref}
                </strong>
                <span>{t.pickupCount(p.count)}</span>
                <span>
                  {dayLabel(p.date, lang)} · {t.slots[p.slot]}
                </span>
                <span
                  className={`rx-chip rx-chip--${p.status === "SCHEDULED" ? "progress" : "neutral"}`}
                >
                  {t.pickupStatus[p.status] ?? p.status}
                </span>
                {p.status === "REQUESTED" ? (
                  <button
                    type="button"
                    className="rx-btn rx-btn--secondary rx-btn--sm"
                    disabled={pending}
                    onClick={() => cancel(p.id)}
                  >
                    {t.cancel}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {picked.size ? (
        <div className="rx-card rx-plist__bar" role="region" aria-label={t.selected(picked.size)}>
          <strong>{t.selected(picked.size)}</strong>
          <button
            type="button"
            className="rx-btn rx-btn--primary"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
          >
            {t.askPickup(picked.size)}
          </button>
          <a
            className="rx-btn rx-btn--secondary"
            href={`/seller/labels?awb=${[...picked].join(",")}&lang=${lang}`}
            target="_blank"
            rel="noopener"
          >
            {t.labels(picked.size)}
          </a>
          {open ? (
            <fieldset className="rx-plist__form">
              <legend className="rx-h3">{t.pickupTitle}</legend>
              <label className="rx-field">
                <span className="rx-field__label">{t.day}</span>
                <select className="rx-input" value={date} onChange={(e) => setDate(e.target.value)}>
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {dayLabel(d, lang)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rx-field" role="radiogroup" aria-label={t.slot}>
                <span className="rx-field__label">{t.slot}</span>
                <div className="rx-plist__slots">
                  {SLOTS.map((s) => (
                    <label key={s} className={`rx-plist__slot${slot === s ? " is-on" : ""}`}>
                      <input
                        type="radio"
                        name="slot"
                        value={s}
                        checked={slot === s}
                        onChange={() => setSlot(s)}
                      />
                      {t.slots[s]}
                    </label>
                  ))}
                </div>
              </div>
              <label className="rx-field">
                <span className="rx-field__label">{t.note}</span>
                <input
                  className="rx-input"
                  maxLength={300}
                  value={note}
                  placeholder={t.notePh}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <p className="rx-field__hint">{t.cutoffHint}</p>
              <button
                type="button"
                className="rx-btn rx-btn--primary"
                disabled={pending || !date}
                onClick={send}
              >
                {pending ? t.sending : t.send}
              </button>
            </fieldset>
          ) : null}
        </div>
      ) : null}

      {rows.length ? (
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label={t.select}
                    checked={all}
                    disabled={selectable.length === 0}
                    onChange={() => setPicked(all ? new Set() : new Set(selectable))}
                  />
                </th>
                <th scope="col">{t.cols.awb}</th>
                <th scope="col">{t.cols.buyer}</th>
                <th scope="col">{t.cols.city}</th>
                <th scope="col" style={{ textAlign: "end" }}>
                  {t.cols.cod}
                </th>
                <th scope="col">{t.cols.status}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.awb} className={picked.has(r.awb) ? "is-picked" : undefined}>
                  <td data-label={t.select}>
                    {canRequestPickup(r) ? (
                      <input
                        type="checkbox"
                        aria-label={`${t.select} ${r.awb}`}
                        checked={picked.has(r.awb)}
                        onChange={() => toggle(r.awb)}
                      />
                    ) : null}
                  </td>
                  <td data-label={t.cols.awb}>
                    <Link href={`/track?awb=${r.awb}&lang=${lang}`} className="rx-ltr">
                      {r.awb}
                    </Link>
                  </td>
                  <td data-label={t.cols.buyer}>{r.receiverName}</td>
                  <td data-label={t.cols.city}>{r.city}</td>
                  <td data-label={t.cols.cod} className="rx-ltr" style={{ textAlign: "end" }}>
                    {r.codMinor ? rs(r.codMinor) : "—"}
                  </td>
                  <td data-label={t.cols.status}>
                    <StatusChip state={r.state} lang={lang} />
                    {r.inPickup ? <span className="rx-plist__tag">{t.inPickup}</span> : null}
                    {canChangeFromList(r.state) ? (
                      <Link
                        href={`/seller/parcels/${r.awb}?lang=${lang}`}
                        className="rx-link rx-plist__edit"
                      >
                        {EDIT_TEXT[lang].change}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <section className="rx-card">
          <p className="rx-lead" style={{ marginTop: 0 }}>
            {t.empty}
          </p>
          <Link href={`/seller/book?lang=${lang}`} className="rx-btn rx-btn--primary">
            {t.emptyBook}
          </Link>
        </section>
      )}
    </div>
  );
}
