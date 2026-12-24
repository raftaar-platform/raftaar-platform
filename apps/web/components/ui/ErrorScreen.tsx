"use client";

import { useEffect, useState } from "react";
import { isStaleDeployError, RELOAD_KEY, shouldAutoReload } from "../../lib/shared/stale-deploy";

/** Friendly bilingual error screen (T-169). Reloads by itself once after a site update. */
export function ErrorScreen({
  error,
  reset,
}: {
  readonly error: Error;
  readonly reset: () => void;
}) {
  const stale = isStaleDeployError(error);
  const [reloading, setReloading] = useState(false);

  // Report once to /admin/health (T-150); a stale deploy is expected, not a fault.
  useEffect(() => {
    if (stale) return;
    try {
      const digest = (error as Error & { digest?: string }).digest;
      void fetch("/api/report-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: window.location.pathname,
          message: String(error?.message ?? "").slice(0, 300),
          digest: digest ?? null,
        }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // never let reporting fail the screen
    }
  }, [error, stale]);

  useEffect(() => {
    if (!stale) return;
    let last: number | null = null;
    try {
      const v = Number(sessionStorage.getItem(RELOAD_KEY));
      last = Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      last = null;
    }
    const now = Date.now();
    if (shouldAutoReload(last, now)) {
      try {
        sessionStorage.setItem(RELOAD_KEY, String(now));
      } catch {
        // storage blocked: still reload once
      }
      setReloading(true);
      window.location.reload();
    }
  }, [stale]);

  return (
    <main className="rx-container rx-section" style={{ maxWidth: 560, paddingTop: 64 }}>
      <h1 className="rx-h2" style={{ marginTop: 0 }}>
        {stale ? "Raftaar was just updated" : "Something went wrong"}
      </h1>
      <p className="rx-urdu" lang="ur" dir="rtl" style={{ fontSize: 22, lineHeight: 2 }}>
        {stale
          ? "رفتار ابھی اپڈیٹ ہوئی ہے۔ صفحہ دوبارہ کھل رہا ہے۔"
          : "کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔"}
      </p>
      <p>
        {stale
          ? "We are opening the new version. If it does not open, press Reload and send your form again."
          : "Please try again. If it keeps happening, contact us on WhatsApp."}
      </p>
      <p className="rx-info-cta">
        <button
          type="button"
          className="rx-btn rx-btn--primary"
          disabled={reloading}
          onClick={() => (stale ? window.location.reload() : reset())}
        >
          Reload · دوبارہ کھولیں
        </button>
        <a className="rx-btn rx-btn--ghost" href="/">
          Home · ہوم
        </a>
      </p>
    </main>
  );
}
