"use client";

import { useEffect, useState } from "react";
import { OUTBOX_CHANGED, pending } from "../../lib/shared/outbox-store";
import { type Wallet, WALLET_TEXT, walletView } from "../../lib/rider/rider-wallet";
import { speak } from "../../lib/shared/voice";
import { Banner } from "../ui/Feedback";

const KEY = "rx-rider-wallet";
const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

/** Wallet card (T-066, FL-18): cash in hand, limit and warnings; last numbers kept for no signal. */
export function RiderWallet({
  lang,
  wallet,
}: {
  readonly lang: "en" | "ur";
  readonly wallet: Wallet | null;
}) {
  const t = WALLET_TEXT[lang];
  const [w, setW] = useState<Wallet | null>(wallet);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [offlineCod, setOfflineCod] = useState(0);

  useEffect(() => {
    try {
      if (wallet) {
        localStorage.setItem(KEY, JSON.stringify({ wallet, at: new Date().toISOString() }));
      } else {
        const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
          wallet: Wallet;
          at: string;
        } | null;
        if (c?.wallet) {
          setW(c.wallet);
          setSavedAt(c.at);
        }
      }
    } catch {
      /* storage off: show what the server sent */
    }
    const count = async () => {
      try {
        const q = await pending();
        setOfflineCod(
          q
            .filter((e) => e.event_type === "deliver")
            .reduce((s, e) => s + (Number(e.payload.cod_minor) || 0), 0),
        );
      } catch {
        setOfflineCod(0);
      }
    };
    const net = () => setOffline(!navigator.onLine);
    net();
    void count();
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    window.addEventListener(OUTBOX_CHANGED, count);
    return () => {
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
      window.removeEventListener(OUTBOX_CHANGED, count);
    };
  }, [wallet]);

  const v = w ? walletView(w, offlineCod) : null;
  const alarm = !v
    ? null
    : v.cash === "LOCKED" || v.atLimit
      ? t.locked
      : v.cash === "WARN"
        ? t.warn
        : null;
  // T-067: say the cash warning once when it appears (voice on only).
  useEffect(() => {
    if (alarm) speak(alarm, lang);
  }, [alarm, lang]);
  if (!w || !v) return null;
  const inHand = w.cashInHandMinor + offlineCod;
  const tone =
    v.cash === "LOCKED" || v.atLimit ? "danger" : v.cash === "WARN" ? "warning" : "success";
  const msg =
    v.cash === "LOCKED" ? t.locked : v.atLimit ? t.atLimit : v.cash === "WARN" ? t.warn : t.ok;
  const when = savedAt
    ? new Date(savedAt).toLocaleTimeString(lang === "ur" ? "ur-PK" : "en-PK", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <section className="rx-card rx-wallet" aria-labelledby="wallet-h">
      <h2 id="wallet-h" className="rx-h3" style={{ marginTop: 0 }}>
        💰 {t.title}
        {w.level !== null ? <span className="rx-chip"> {t.level(w.level)}</span> : null}
      </h2>
      <dl className="rx-wallet__grid">
        <div>
          <dt>{t.inHand}</dt>
          <dd className="rx-ltr" dir="ltr">
            <strong>{rs(inHand)}</strong>
          </dd>
        </div>
        <div>
          <dt>{t.codOut}</dt>
          <dd className="rx-ltr" dir="ltr">
            {rs(Math.max(0, w.codOutMinor - offlineCod))}
          </dd>
        </div>
        {w.cashLimitMinor !== null ? (
          <div>
            <dt>{t.limit}</dt>
            <dd className="rx-ltr" dir="ltr">
              {rs(w.cashLimitMinor)}
            </dd>
          </div>
        ) : null}
        {w.depositMinor > 0 ? (
          <div>
            <dt>{t.deposit}</dt>
            <dd className="rx-ltr" dir="ltr">
              {rs(w.depositMinor)}
            </dd>
          </div>
        ) : null}
      </dl>
      {v.used !== null ? (
        <progress className="rx-wallet__bar" max={1} value={v.used} aria-label={t.limit} />
      ) : null}
      {w.parcelCap !== null ? <p className="rx-field__hint">{t.cap(w.parcelCap)}</p> : null}
      {v.next ? (
        <p className="rx-field__hint">{t.next(v.next.level, v.next.left, rs(v.next.limitMinor))}</p>
      ) : null}
      <Banner tone={tone}>{msg}</Banner>
      {offline || when ? <p className="rx-field__hint">{t.offline(when ?? "—")}</p> : null}
    </section>
  );
}
