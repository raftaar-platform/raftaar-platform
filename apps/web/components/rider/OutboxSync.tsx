"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { syncOutbox } from "../../app/rider/actions";
import { backoffMs, isFinished, OUTBOX_TEXT } from "../../lib/outbox";
import { deviceId, OUTBOX_CHANGED, pending, remove } from "../../lib/outbox-store";
import { Banner } from "../ui/Feedback";

/** Rider PWA shell (T-062): installs the service worker, shows online state and sends queued work. */
export function OutboxSync({ lang }: { readonly lang: "en" | "ur" }) {
  const t = OUTBOX_TEXT[lang];
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [count, setCount] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const failures = useRef(0);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshCount = useCallback(async () => {
    try {
      setCount((await pending()).length);
    } catch {
      setCount(0);
    }
  }, []);

  const flush = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true;
    try {
      const queue = await pending();
      if (!queue.length) return;
      const r = await syncOutbox(deviceId(), queue.slice(0, 100));
      if (!r.ok) throw new Error("sync");
      const finished = r.outcomes.filter((o) => isFinished(o.status));
      await remove(finished.map((o) => o.client_event_id));
      const conflicts = finished.filter((o) => o.status !== "APPLIED");
      const awbOf = (id: string) =>
        String(queue.find((e) => e.client_event_id === id)?.payload.awb ?? "");
      setNote(
        conflicts.length
          ? conflicts.map((c) => t.conflict(awbOf(c.client_event_id))).join(" ")
          : t.sent(finished.length),
      );
      failures.current = 0;
      router.refresh();
    } catch {
      failures.current += 1;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), backoffMs(failures.current));
    } finally {
      busy.current = false;
      void refreshCount();
    }
  }, [refreshCount, router, t]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/rider" }).catch(() => undefined);
    }
    setOnline(navigator.onLine);
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    const changed = () => {
      void refreshCount();
      void flush();
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener(OUTBOX_CHANGED, changed);
    const every = setInterval(() => void flush(), 60_000);
    void refreshCount();
    void flush();
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener(OUTBOX_CHANGED, changed);
      clearInterval(every);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush, refreshCount]);

  return (
    <div className="rx-outbox" aria-live="polite">
      {!online ? <Banner tone="warning">{t.offline}</Banner> : null}
      {count > 0 ? <span className="rx-chip rx-chip--warning">{t.pending(count)}</span> : null}
      {note ? <p className="rx-field__hint">{note}</p> : null}
    </div>
  );
}
