"use client";

import { useRef, useState } from "react";
import { saveShopProfile } from "../../app/dukaan/market-actions";
import { SHOP_TEXT, type ShopLang } from "../../lib/market/shop-text";
import { type ShopPhoto, ShopPhotos } from "./ShopPhotos";

export interface ShopProfileValues {
  readonly name: string;
  readonly city: string;
  readonly phone: string;
  readonly area: string;
  readonly hours: string;
  readonly about: string;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly showPhone: boolean;
  readonly photo: ShopPhoto | null;
}

/** T-568: one short form — photo, name, area, city, phone; hours, about and map pin optional. */
export function ShopProfileForm({
  lang,
  v,
}: {
  readonly lang: ShopLang;
  readonly v: ShopProfileValues;
}) {
  const t = SHOP_TEXT[lang];
  const nameRef = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    v.lat !== null && v.lng !== null ? { lat: v.lat, lng: v.lng } : null,
  );
  const [pinBusy, setPinBusy] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) return;
    setPinBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin({ lat: p.coords.latitude, lng: p.coords.longitude });
        setPinBusy(false);
      },
      () => setPinBusy(false),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <form action={saveShopProfile} className="rx-card rx-shopform">
      <input type="hidden" name="lang" value={lang} />
      <fieldset className="rx-field">
        <legend className="rx-field__label">{t.shopPhoto}</legend>
        <ShopPhotos
          lang={lang}
          name="photo_path"
          max={1}
          initial={v.photo ? [v.photo] : []}
          shopName={() => nameRef.current?.value ?? ""}
        />
      </fieldset>
      <label className="rx-field">
        <span className="rx-field__label">{t.shopName}</span>
        <input
          ref={nameRef}
          className="rx-input"
          name="name"
          required
          minLength={2}
          maxLength={80}
          defaultValue={v.name}
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.area}</span>
        <input className="rx-input" name="area" maxLength={80} defaultValue={v.area} />
        <span className="rx-field__hint">{t.areaHint}</span>
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.city}</span>
        <input className="rx-input" name="city" maxLength={60} defaultValue={v.city} />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.phone}</span>
        <input
          className="rx-input rx-ltr"
          name="phone"
          inputMode="tel"
          dir="ltr"
          defaultValue={v.phone}
        />
        <span className="rx-field__hint">{t.phoneHint}</span>
      </label>
      <label className="rx-check">
        <input type="checkbox" name="show_phone" defaultChecked={v.showPhone} /> {t.showPhone}
      </label>
      <details className="rx-shopform__more">
        <summary>
          {t.hours} · {t.about} · {t.pin}
        </summary>
        <label className="rx-field">
          <span className="rx-field__label">{t.hours}</span>
          <input className="rx-input" name="hours" maxLength={80} defaultValue={v.hours} />
          <span className="rx-field__hint">{t.hoursHint}</span>
        </label>
        <label className="rx-field">
          <span className="rx-field__label">{t.about}</span>
          <textarea
            className="rx-input"
            name="about"
            maxLength={300}
            rows={3}
            defaultValue={v.about}
          />
        </label>
        <div className="rx-field">
          <span className="rx-field__label">{t.pin}</span>
          <input type="hidden" name="lat" value={pin ? String(pin.lat) : ""} />
          <input type="hidden" name="lng" value={pin ? String(pin.lng) : ""} />
          <div className="rx-shopphotos__pick">
            <button
              type="button"
              className="rx-btn rx-btn--secondary"
              onClick={locate}
              disabled={pinBusy}
            >
              📍 {pin ? t.pinSet : t.usePin}
            </button>
            {pin ? (
              <button type="button" className="rx-btn rx-btn--ghost" onClick={() => setPin(null)}>
                {t.pinClear}
              </button>
            ) : null}
          </div>
        </div>
      </details>
      <button
        className="rx-btn rx-btn--primary rx-btn--lg"
        type="submit"
        name="submit"
        value="review"
      >
        {t.saveSubmit}
      </button>
      <button className="rx-btn rx-btn--secondary" type="submit" name="submit" value="draft">
        {t.saveDraft}
      </button>
    </form>
  );
}
