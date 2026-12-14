"use client";

import { useEffect, useState } from "react";
import { countUp, goalProgress } from "../lib/delivery-goal";

/** Live delivered-parcel counter with progress to the 1,000+ goal (T-167). */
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
            Parcels delivered so far{" "}
            <span className="rx-urdu" lang="ur">
              اب تک پہنچائے گئے پارسل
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
            Our first goal: <strong>{g.goal.toLocaleString("en-PK")}+ deliveries</strong>
          </p>
          <p className="rx-urdu" lang="ur" dir="rtl">
            ہمارا پہلا ہدف: {g.goal.toLocaleString("en-PK")}+ ڈیلیوریز
          </p>
          <div
            className="rx-counter__bar"
            role="progressbar"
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
