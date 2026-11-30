/**
 * Compact tracking box (founder feedback 30 Nov): 14 characters, upper case, one button.
 * Works without JavaScript: it submits to /track, which validates on the server.
 */
export function TrackForm({
  dark = false,
  defaultValue,
  lang = "en",
}: {
  readonly dark?: boolean;
  readonly defaultValue?: string;
  readonly lang?: "en" | "ur";
}) {
  const ur = lang === "ur";
  return (
    <form action="/track" method="get" className={`rx-track ${dark ? "rx-track--dark" : ""}`}>
      <label htmlFor="awb" className="rx-track__label">
        {ur ? "اپنا پارسل ٹریک کریں" : "Track your parcel"}
      </label>
      <div className="rx-track__box">
        <input
          id="awb"
          name="awb"
          required
          maxLength={14}
          autoComplete="off"
          spellCheck={false}
          placeholder="REPK0000000018"
          defaultValue={defaultValue}
          className="rx-track__input"
        />
        <button type="submit" className="rx-btn rx-btn--brand">
          {ur ? "ٹریک" : "Track"}
        </button>
      </div>
    </form>
  );
}
