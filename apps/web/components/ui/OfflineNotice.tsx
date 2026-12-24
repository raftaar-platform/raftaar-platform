"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * T-042: a plain warning when the phone loses signal, so a hub, counter or seller tap that cannot
 * reach the server is not mistaken for a saved change. The rider app has its own offline queue and
 * message (OutboxSync), so it is skipped there.
 */
export function OfflineNotice() {
  const path = usePathname() ?? "";
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  if (online || path.startsWith("/rider")) return null;
  return (
    <div className="rx-offline" role="alert">
      <span>No internet. Changes are not saved until the signal returns.</span>{" "}
      <span lang="ur" dir="rtl">
        انٹرنیٹ نہیں ہے۔ سگنل آنے تک تبدیلیاں محفوظ نہیں ہوں گی۔
      </span>
    </div>
  );
}
