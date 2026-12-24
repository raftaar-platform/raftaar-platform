"use client";

import { useEffect, useState } from "react";
import { countUp, FIRST_GOAL, goalProgress } from "../lib/public/delivery-goal";

/** Live delivered-parcel counter since 22 Jan 2026 with progress to the next goal (T-167, T-173). */
export function DeliveryCounter() {
  const [target, setTarget] = useState<number | null>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { delivered?: number | null } | null) => {
        if (alive) setTarget(typeof j?.delivered === "number" ? j.delivered : 0);
      })
      .catch(() => alive && setTarget(0));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (target === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1600;
      setShown(countUp(target, t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  const g = goalProgress(target);
  return (
    <section className="rx-counter" aria-label="Deliveries so far">
      <div className="rx-container rx-counter__inner">
        <div>
          <p className="rx-counter__label">
            Alhamdulillah: parcels delivered since 22 January 2026{" "}
            <span className="rx-urdu" lang="ur">
              الحمدللہ، 22 جنوری 2026 سے اب تک پہنچائے گئے پارسل
            </span>
          </p>
          {target === 0 ? (
            <p className="rx-counter__soon">
              Counting starts with our Islamabad launch
              <span className="rx-urdu" lang="ur" dir="rtl">
                گنتی اسلام آباد لانچ کے ساتھ شروع ہوگی
              </span>
            </p>
          ) : (
            <p className="rx-counter__num" aria-live="polite">
              {shown.toLocaleString("en-PK")}
            </p>
          )}
        </div>
        <div className="rx-counter__goal">
          <p>
            {g.goal > FIRST_GOAL ? "Our next goal" : "Our first goal"}:{" "}
            <strong>{g.goal.toLocaleString("en-PK")}+ deliveries</strong>
          </p>
          <p className="rx-urdu" lang="ur" dir="rtl">
            {g.goal > FIRST_GOAL ? "ہمارا اگلا ہدف" : "ہمارا پہلا ہدف"}:{" "}
            {g.goal.toLocaleString("en-PK")}+ ڈیلیوریز
          </p>
          <div
            className="rx-counter__bar"
            role="progressbar"
            aria-label="Progress to the delivery goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={g.percent}
          >
            <span style={{ width: `${Math.max(2, g.percent)}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
