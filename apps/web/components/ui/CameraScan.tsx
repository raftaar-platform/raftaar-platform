"use client";

import { useEffect, useRef, useState } from "react";
import { awbFromScan } from "../../lib/shared/camera-scan";

/** Minimal typing for the browser BarcodeDetector (Chrome on Android, Edge, Samsung Internet). */
interface Detected {
  readonly rawValue: string;
}
interface Detector {
  detect(source: HTMLVideoElement): Promise<Detected[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const TEXT = {
  en: {
    open: "Scan with camera",
    close: "Done",
    hint: "Point the camera at the barcode or QR code on the label.",
    unsupported: "This browser cannot scan. Use Chrome on Android, or type the number.",
    denied: "Camera permission was refused. Allow the camera in the browser settings.",
    got: (awb: string) => `Scanned ${awb}`,
    count: (n: number) => `${n} scanned`,
  },
  ur: {
    open: "کیمرے سے اسکین کریں",
    close: "مکمل",
    hint: "کیمرہ لیبل کے بارکوڈ یا QR کوڈ کی طرف کریں۔",
    unsupported: "یہ براؤزر اسکین نہیں کر سکتا۔ اینڈرائیڈ پر کروم استعمال کریں، یا نمبر لکھیں۔",
    denied: "کیمرے کی اجازت نہیں ملی۔ براؤزر کی سیٹنگ میں کیمرہ کی اجازت دیں۔",
    got: (awb: string) => `${awb} اسکین ہو گیا`,
    count: (n: number) => `${n} اسکین`,
  },
} as const;

/**
 * Phone-camera scanner (T-170). Calls onCode with each new tracking number. In "many" mode the
 * camera stays open for a pile of parcels; in "one" mode it closes after the first scan.
 */
export function CameraScan({
  lang,
  onCode,
  mode = "many",
}: {
  readonly lang: "en" | "ur";
  readonly onCode: (awb: string) => void;
  readonly mode?: "one" | "many";
}) {
  const t = TEXT[lang];
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const seen = useRef(new Set<string>());
  const cb = useRef(onCode);
  cb.current = onCode;

  useEffect(() => {
    if (!open) return;
    const Ctor = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setNote(t.unsupported);
      return;
    }
    let stream: MediaStream | null = null;
    let timer = 0;
    let alive = true;
    const detector = new Ctor({ formats: ["code_128", "qr_code"] });

    const tick = async () => {
      if (!alive || !video.current) return;
      try {
        const found = await detector.detect(video.current);
        for (const f of found) {
          const awb = awbFromScan(f.rawValue);
          if (!awb || seen.current.has(awb)) continue;
          seen.current.add(awb);
          cb.current(awb);
          setCount((c) => c + 1);
          setNote(t.got(awb));
          navigator.vibrate?.(80);
          if (mode === "one") {
            setOpen(false);
            return;
          }
        }
      } catch {
        // a frame that cannot be read: try the next one
      }
      if (alive) timer = window.setTimeout(tick, 250);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then(async (s) => {
        if (!alive) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        tick();
      })
      .catch(() => setNote(t.denied));

    return () => {
      alive = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [open, mode, t]);

  return (
    <div className="rx-camscan">
      {!open ? (
        <button
          type="button"
          className="rx-btn rx-btn--secondary"
          onClick={() => {
            setNote(null);
            setCount(0);
            seen.current = new Set();
            setOpen(true);
          }}
        >
          <span aria-hidden="true">📷 </span>
          {t.open}
        </button>
      ) : (
        <div className="rx-camscan__panel">
          <video ref={video} className="rx-camscan__video" playsInline muted />
          <p className="rx-field__hint">{t.hint}</p>
          {note ? (
            <p className="rx-camscan__note" role="status">
              {note}
              {mode === "many" && count > 0 ? ` · ${t.count(count)}` : ""}
            </p>
          ) : null}
          <button type="button" className="rx-btn rx-btn--primary" onClick={() => setOpen(false)}>
            {t.close}
          </button>
        </div>
      )}
    </div>
  );
}
