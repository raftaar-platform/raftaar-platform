"use client";

import { useEffect, useRef, useState } from "react";
import { checkAwb } from "../../lib/shared/awb-input";
import {
  manualKg,
  parseScaleLine,
  SCALE_BAUD_RATES,
  type ScaleReading,
  splitLines,
} from "../../lib/counter/counter-device";
import { COUNTER_TEXT } from "../../lib/counter/counter-text";

// Minimal Web Serial types (Chrome/Edge desktop). Other browsers fall back to typed weight.
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}
interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
}
const serialApi = (): SerialLike | null =>
  typeof navigator !== "undefined" && "serial" in navigator
    ? (navigator as unknown as { serial: SerialLike }).serial
    : null;

type Checks = { scan: boolean; scale: boolean; print: boolean };
const CHECKS_KEY = "rx_counter_checks";

function loadChecks(): Checks {
  try {
    const v = JSON.parse(localStorage.getItem(CHECKS_KEY) ?? "{}") as Partial<Checks>;
    return { scan: v.scan === true, scale: v.scale === true, print: v.print === true };
  } catch {
    return { scan: false, scale: false, print: false };
  }
}

const kgText = (g: number) => `${(g / 1000).toFixed(3)} kg`;

export function CounterShell({ lang }: { readonly lang: "en" | "ur" }) {
  const t = COUNTER_TEXT[lang];
  const [scans, setScans] = useState<string[]>([]);
  const [scanErr, setScanErr] = useState(false);
  const [reading, setReading] = useState<ScaleReading | null>(null);
  const [connected, setConnected] = useState(false);
  const [baud, setBaud] = useState<number>(SCALE_BAUD_RATES[0]);
  const [scaleErr, setScaleErr] = useState(false);
  const [manual, setManual] = useState("");
  const [checks, setChecks] = useState<Checks>({ scan: false, scale: false, print: false });
  const [hasSerial, setHasSerial] = useState(false);
  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHasSerial(serialApi() !== null);
    setChecks(loadChecks());
    scanRef.current?.focus();
  }, []);

  const mark = (k: keyof Checks) =>
    setChecks((c) => {
      const n = { ...c, [k]: true };
      try {
        localStorage.setItem(CHECKS_KEY, JSON.stringify(n));
      } catch {
        /* private mode: checks just are not remembered */
      }
      return n;
    });

  const onScan = (raw: string) => {
    const r = checkAwb(raw);
    if (!r.ok) return setScanErr(true);
    setScanErr(false);
    setScans((s) => [r.awb, ...s.filter((x) => x !== r.awb)].slice(0, 10));
    mark("scan");
  };

  const connect = async () => {
    const api = serialApi();
    if (!api) return;
    setScaleErr(false);
    try {
      const port = await api.requestPort();
      await port.open({ baudRate: baud });
      portRef.current = port;
      setConnected(true);
      const reader = port.readable?.getReader();
      if (!reader) throw new Error("no reader");
      readerRef.current = reader;
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parts = splitLines(buf + dec.decode(value, { stream: true }));
        buf = parts.rest;
        for (const line of parts.lines) {
          const w = parseScaleLine(line);
          if (w) {
            setReading(w);
            if (w.stable) {
              mark("scale");
              // The booking form below listens for a stable weight (T-060).
              window.dispatchEvent(new CustomEvent("rx-scale", { detail: w.grams }));
            }
          }
        }
      }
    } catch {
      setScaleErr(true);
    } finally {
      setConnected(false);
    }
  };

  const disconnect = async () => {
    try {
      await readerRef.current?.cancel();
      readerRef.current?.releaseLock();
      await portRef.current?.close();
    } catch {
      /* already closed */
    }
    portRef.current = null;
    setConnected(false);
  };

  const manualG = manual ? manualKg(manual) : null;

  return (
    <div className="rx-counter__grid">
      <section className="rx-card" aria-labelledby="checks-h">
        <h2 id="checks-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.checks}
        </h2>
        <ul className="rx-counter__checks">
          {(
            [
              ["scan", t.scanTitle],
              ["scale", t.scaleTitle],
              ["print", t.printTitle],
            ] as const
          ).map(([k, label]) => (
            <li key={k} className={checks[k] ? "is-ok" : undefined}>
              {checks[k] ? "✓" : "○"} {label}: {checks[k] ? t.ready : t.notYet}
            </li>
          ))}
        </ul>
      </section>

      <section className="rx-card" aria-labelledby="scan-h">
        <h2 id="scan-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.scanTitle}
        </h2>
        <p className="rx-field__hint">{t.scanHint}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget.elements.namedItem("scan") as HTMLInputElement;
            onScan(f.value);
            f.value = "";
            f.focus();
          }}
        >
          <input
            ref={scanRef}
            name="scan"
            className="rx-input rx-ltr rx-counter__scan"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t.scanPh}
            aria-label={t.scanPh}
            aria-invalid={scanErr}
          />
        </form>
        {scanErr ? <p className="rx-counter__err">{t.scanBad}</p> : null}
        {scans.length ? (
          <>
            <p className="rx-field__hint">{t.scanned}</p>
            <ol className="rx-counter__scans rx-ltr" dir="ltr">
              {scans.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
          </>
        ) : null}
      </section>

      <section className="rx-card" aria-labelledby="scale-h">
        <h2 id="scale-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.scaleTitle}
        </h2>
        <p className="rx-field__hint">{hasSerial ? t.scaleHint : t.noSerial}</p>
        {hasSerial ? (
          <div className="rx-counter__row">
            <label className="rx-field" style={{ minWidth: 120 }}>
              <span className="rx-field__label">{t.baud}</span>
              <select
                className="rx-input"
                value={baud}
                onChange={(e) => setBaud(Number(e.target.value))}
                disabled={connected}
              >
                {SCALE_BAUD_RATES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            {connected ? (
              <button
                type="button"
                className="rx-btn rx-btn--secondary"
                onClick={() => void disconnect()}
              >
                {t.disconnect}
              </button>
            ) : (
              <button
                type="button"
                className="rx-btn rx-btn--primary"
                onClick={() => void connect()}
              >
                {t.connect}
              </button>
            )}
          </div>
        ) : null}
        <p className="rx-counter__weight rx-ltr" dir="ltr" aria-live="polite">
          {reading ? kgText(reading.grams) : connected ? "—" : ""}
        </p>
        {connected ? (
          <p className="rx-field__hint">
            {reading ? (reading.stable ? t.stable : t.moving) : t.waiting}
          </p>
        ) : null}
        {scaleErr ? <p className="rx-counter__err">{t.scaleError}</p> : null}
        <label className="rx-field">
          <span className="rx-field__label">{t.manual}</span>
          <input
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="decimal"
            placeholder={t.manualPh}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onBlur={() => manualG && mark("scale")}
          />
        </label>
        {manual && manualG === null ? <p className="rx-counter__err">{t.manualBad}</p> : null}
        {manualG ? (
          <p className="rx-field__hint rx-ltr" dir="ltr">
            {kgText(manualG)}
          </p>
        ) : null}
      </section>

      <section className="rx-card" aria-labelledby="print-h">
        <h2 id="print-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.printTitle}
        </h2>
        <ol className="rx-counter__tips">
          {t.printHint.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ol>
        <a
          href={`/counter/test-label?lang=${lang}`}
          target="_blank"
          rel="noopener"
          className="rx-btn rx-btn--primary"
          onClick={() => mark("print")}
        >
          {t.printTest}
        </a>
      </section>
    </div>
  );
}
