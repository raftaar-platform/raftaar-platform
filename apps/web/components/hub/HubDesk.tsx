"use client";

import { useRouter } from "next/navigation";
import { CameraScan } from "../ui/CameraScan";
import { appendScan } from "../../lib/shared/camera-scan";
import { planRun, type RiderRoom, zoneFor } from "@raftaar/domain";
import type { Zone } from "../../lib/hub/hub-sort";
import { useRef, useState, useTransition } from "react";
import { dispatchParcels, type HubResult, receiveParcels, recordCall } from "../../app/hub/actions";
import { type HubBoard, type ScanResult, scannedAwbs } from "../../lib/hub/hub";
import { HUB_TEXT, type HubLang } from "../../lib/hub/hub-text";

import { Banner } from "../ui/Feedback";
import { rs } from "../../lib/shared/format";

/** Hub desk (T-111): scan parcels in, then hand ready parcels to a rider. Built for barcode scanners. */
export function HubDesk({
  lang,
  board,
  canDispatch = true,
  zones = [],
  rooms = {},
}: {
  readonly lang: HubLang;
  readonly board: HubBoard;
  /** Gateways (T-130) do not hand parcels to riders. */
  readonly canDispatch?: boolean;
  /** T-135: delivery zones of this hub and each rider's room right now. */
  readonly zones?: readonly Zone[];
  readonly rooms?: Readonly<Record<string, RiderRoom>>;
}) {
  const t = HUB_TEXT[lang];
  const router = useRouter();
  const node = board.node?.id ?? "";
  const [text, setText] = useState("");
  const [results, setResults] = useState<readonly ScanResult[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [rider, setRider] = useState(board.riders[0]?.id ?? "");
  const [pending, start] = useTransition();
  const [callMsg, setCallMsg] = useState<"ok" | "bad" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const scan = scannedAwbs(text);

  const done = (r: HubResult) => {
    setFailed(r.ok ? null : (r.reason ?? ""));
    setResults(r.ok ? r.rows : null);
    if (r.ok) router.refresh();
  };
  const receive = () =>
    start(async () => {
      const r = await receiveParcels(node, text);
      done(r);
      if (r.ok) setText("");
      box.current?.focus();
    });
  const dispatch = () =>
    start(async () => {
      done(await dispatchParcels(node, rider, [...picked]));
      setPicked(new Set());
    });
  const call = (form: FormData) =>
    start(async () => {
      const r = await recordCall(form);
      setCallMsg(r.ok ? "ok" : "bad");
    });
  const toggle = (awb: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(awb)) n.delete(awb);
      else n.add(awb);
      return n;
    });

  const groups = (() => {
    const by = new Map<string, HubBoard["ready"][number][]>();
    for (const p of board.ready) {
      const z = zoneFor(p.area, zones) ?? "";
      by.set(z, [...(by.get(z) ?? []), p]);
    }
    const ordered = [
      ...zones.map((z) => ({ id: z.id, name: z.name })),
      { id: "", name: t.zoneOther },
    ];
    return ordered
      .map((z) => ({ ...z, parcels: by.get(z.id) ?? [] }))
      .filter((g) => g.parcels.length > 0);
  })();
  const roomText = (id: string) => {
    const r = rooms[id];
    if (!r) return "";
    if (r.blocked) return ` · ${t.blocked}`;
    const bits = [
      r.cashRoomMinor === null ? null : t.roomCash(rs(r.cashRoomMinor)),
      r.parcelRoom === null ? null : t.roomParcels(r.parcelRoom),
    ].filter(Boolean);
    return bits.length ? ` · ${bits.join(", ")}` : "";
  };
  const fill = (parcels: HubBoard["ready"][number][]) => {
    const room = rooms[rider] ?? { blocked: false, cashRoomMinor: null, parcelRoom: null };
    const plan = planRun(
      parcels.map((p) => ({ awb: p.awb, codMinor: p.codMinor })),
      room,
    );
    setPicked(new Set(plan.take));
    setNotice(plan.take.length === 0 ? t.noRoom : null);
  };

  return (
    <div className="rx-settings">
      <div className="rx-hub__counts">
        <span className="rx-chip rx-chip--progress">{t.ofd(board.outForDelivery)}</span>
        <span className="rx-chip rx-chip--neutral">{t.outbound(board.outbound)}</span>
      </div>

      <section className="rx-card" aria-labelledby="rcv-h">
        <h2 id="rcv-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.receive}
        </h2>
        <p className="rx-field__hint">{t.receiveHint}</p>
        <textarea
          ref={box}
          className="rx-input rx-hub__scan rx-ltr"
          dir="ltr"
          rows={4}
          value={text}
          placeholder={t.scanPh}
          aria-label={t.scanPh}
          autoFocus
          spellCheck={false}
          autoCapitalize="characters"
          onChange={(e) => setText(e.target.value)}
        />
        <CameraScan lang={lang} onCode={(awb) => setText((v) => appendScan(v, awb))} />
        {scan.invalid.length ? (
          <p className="rx-bulk__errors">{t.invalid(scan.invalid.join(", "))}</p>
        ) : null}
        <button
          type="button"
          className="rx-btn rx-btn--primary rx-btn--lg"
          disabled={pending || scan.valid.length === 0}
          onClick={receive}
        >
          {pending ? t.working : t.receiveBtn(scan.valid.length)}
        </button>
      </section>

      {failed !== null ? <Banner tone="danger">{t.errors[failed] ?? t.other}</Banner> : null}
      {results ? (
        <section className="rx-card" aria-live="polite" aria-labelledby="res-h">
          <h2 id="res-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.results}
          </h2>
          <ul className="rx-hub__results">
            {results.map((r) => (
              <li key={r.awb} className={r.ok ? "is-ok" : "is-bad"}>
                <span className="rx-ltr" dir="ltr">
                  {r.awb}
                </span>
                <span>
                  {r.ok
                    ? r.attempt
                      ? t.dispatched(r.attempt)
                      : r.local === false
                        ? t.toOutbound
                        : t.toLocal
                    : (t.errors[r.error ?? ""] ?? t.other)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rx-card" aria-labelledby="call-h">
        <h2 id="call-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.call}
        </h2>
        <p className="rx-field__hint">{t.callHint}</p>
        {board.needsCall.length > 0 ? (
          <Banner tone="warning">
            <strong>{t.needsCall}</strong>
            <ul className="rx-plist">
              {board.needsCall.map((p) => (
                <li key={p.awb}>
                  <span className="rx-ltr" dir="ltr">
                    {p.awb}
                  </span>{" "}
                  · {p.rider}
                </li>
              ))}
            </ul>
          </Banner>
        ) : null}
        <form action={call} className="rx-kyc__form">
          <input
            name="awb"
            className="rx-input rx-ltr"
            dir="ltr"
            placeholder={t.scanPh}
            aria-label={t.scanPh}
            required
          />
          <input
            name="name"
            className="rx-input"
            placeholder={t.callName}
            aria-label={t.callName}
            maxLength={120}
            required
          />
          <input
            name="note"
            className="rx-input"
            placeholder={t.callNote}
            aria-label={t.callNote}
            maxLength={500}
          />
          <div className="rx-plist__slots" role="radiogroup" aria-label={t.call}>
            <label className="rx-plist__slot">
              <input type="radio" name="confirmed" value="yes" defaultChecked /> {t.callYes}
            </label>
            <label className="rx-plist__slot">
              <input type="radio" name="confirmed" value="no" /> {t.callNo}
            </label>
          </div>
          <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
            {t.callSave}
          </button>
        </form>
        {callMsg ? (
          <Banner tone={callMsg === "ok" ? "success" : "danger"}>
            {callMsg === "ok" ? t.callOk : t.other}
          </Banner>
        ) : null}
      </section>

      <section className="rx-card" aria-labelledby="ready-h">
        <h2 id="ready-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.ready} ({board.ready.length})
        </h2>
        {board.ready.length === 0 ? (
          <p className="rx-field__hint">{t.none}</p>
        ) : (
          <>
            {notice ? <p className="rx-bulk__errors">{notice}</p> : null}
            {groups.map((g) => (
              <div key={g.id || "other"} className="rx-hub__zone">
                {zones.length ? (
                  <div className="rx-hub__zonehead">
                    <h3 className="rx-h3">
                      {g.name} · {g.parcels.length}
                    </h3>
                    {canDispatch && rider ? (
                      <button
                        type="button"
                        className="rx-btn rx-btn--ghost"
                        onClick={() => fill(g.parcels)}
                      >
                        {t.fillRun}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <ul className="rx-hub__ready">
                  {g.parcels.map((p) => (
                    <li key={p.awb}>
                      <label>
                        <input
                          type="checkbox"
                          checked={picked.has(p.awb)}
                          onChange={() => toggle(p.awb)}
                        />
                        <span className="rx-ltr" dir="ltr">
                          {p.awb}
                        </span>
                      </label>
                      <span className="rx-hub__area" dir="auto">
                        {p.area}
                      </span>
                      <span className="rx-ltr">{p.codMinor ? rs(p.codMinor) : "—"}</span>
                      {p.attempts ? (
                        <span className="rx-chip rx-chip--warning">{t.attempts(p.attempts)}</span>
                      ) : null}
                      {p.retryOn ? (
                        <span className="rx-chip rx-chip--progress">
                          <span className="rx-ltr">{t.retryOn(p.retryOn)}</span>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!canDispatch ? null : board.riders.length === 0 ? (
              <p className="rx-field__hint">{t.noRiders}</p>
            ) : (
              <div className="rx-hub__dispatch">
                <label className="rx-field">
                  <span className="rx-field__label">{t.rider}</span>
                  <select
                    className="rx-input rx-select"
                    value={rider}
                    onChange={(e) => setRider(e.target.value)}
                  >
                    {board.riders.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {t.out(r.outNow)}
                        {roomText(r.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="rx-btn rx-btn--primary"
                  disabled={pending || picked.size === 0 || !rider}
                  onClick={dispatch}
                >
                  {t.dispatch(picked.size)}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
