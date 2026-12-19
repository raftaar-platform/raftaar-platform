"use client";

import { useRef } from "react";

/** Text box for a location, with a button that fills in the phone's current position. */
export function ShopLocation({
  name,
  label,
  button,
}: {
  readonly name: string;
  readonly label: string;
  readonly button: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <label className="rx-field">
      <span className="rx-field__label">{label}</span>
      <span style={{ display: "flex", gap: 8 }}>
        <input
          ref={ref}
          className="rx-input rx-ltr"
          dir="ltr"
          name={name}
          required
          placeholder="33.7215,73.0433"
        />
        <button
          type="button"
          className="rx-btn rx-btn--secondary"
          onClick={() =>
            navigator.geolocation?.getCurrentPosition(
              (p) => {
                if (ref.current)
                  ref.current.value = `${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
              },
              () => undefined,
              { enableHighAccuracy: true, timeout: 10_000 },
            )
          }
        >
          {button}
        </button>
      </span>
    </label>
  );
}
