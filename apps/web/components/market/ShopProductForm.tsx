"use client";

import { useState } from "react";
import { saveShopProduct } from "../../app/dukaan/market-actions";
import { SHOP_TEXT, type ShopLang } from "../../lib/market/shop-text";
import { type ShopPhoto, ShopPhotos } from "./ShopPhotos";

export interface ProductFormValues {
  readonly id: string | null;
  readonly title: string;
  readonly price: string;
  readonly details: string;
  readonly categoryId: string | null;
  readonly inStock: boolean;
  readonly itemId: string | null;
  readonly photos: readonly ShopPhoto[];
}

/** T-568: photo, name and price first; details, category and stock tucked under "more". */
export function ShopProductForm({
  lang,
  v,
  categories,
  items,
}: {
  readonly lang: ShopLang;
  readonly v: ProductFormValues;
  readonly categories: readonly { id: string; name: string }[];
  readonly items: readonly { id: string; name: string; sell_price_minor: number | null }[];
}) {
  const t = SHOP_TEXT[lang];
  const [title, setTitle] = useState(v.title);
  const [price, setPrice] = useState(v.price);
  const [itemId, setItemId] = useState(v.itemId ?? "");

  return (
    <form action={saveShopProduct} className="rx-card rx-shopform">
      <input type="hidden" name="lang" value={lang} />
      {v.id ? <input type="hidden" name="listing" value={v.id} /> : null}
      <input type="hidden" name="item" value={itemId} />
      {!v.id && items.length > 0 ? (
        <label className="rx-field">
          <span className="rx-field__label">{t.fromDukaan}</span>
          <select
            className="rx-input"
            value={itemId}
            onChange={(e) => {
              const it = items.find((x) => x.id === e.target.value);
              setItemId(e.target.value);
              if (it) {
                setTitle(it.name);
                if (it.sell_price_minor) setPrice(String(it.sell_price_minor / 100));
              }
            }}
          >
            <option value="">—</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name}
              </option>
            ))}
          </select>
          <span className="rx-field__hint">{t.fromDukaanHint}</span>
        </label>
      ) : null}
      <fieldset className="rx-field">
        <legend className="rx-field__label">{t.photos}</legend>
        <ShopPhotos lang={lang} name="photo_path" max={3} initial={v.photos} />
        <span className="rx-field__hint">{t.photosHint}</span>
      </fieldset>
      <label className="rx-field">
        <span className="rx-field__label">{t.title}</span>
        <input
          className="rx-input"
          name="title"
          required
          minLength={3}
          maxLength={120}
          dir="auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <span className="rx-field__hint">{t.titleHint}</span>
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.price}</span>
        <input
          className="rx-input rx-ltr"
          name="price"
          required
          inputMode="decimal"
          dir="ltr"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      <details
        className="rx-shopform__more"
        open={Boolean(v.details || v.categoryId || !v.inStock)}
      >
        <summary>
          {t.details} · {t.category}
        </summary>
        <label className="rx-field">
          <span className="rx-field__label">{t.details}</span>
          <textarea
            className="rx-input"
            name="details"
            maxLength={2000}
            rows={3}
            dir="auto"
            defaultValue={v.details}
          />
        </label>
        <label className="rx-field">
          <span className="rx-field__label">{t.category}</span>
          <select className="rx-input" name="category" defaultValue={v.categoryId ?? ""}>
            <option value="">{t.noCategory}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="rx-check">
          <input type="checkbox" name="stock" value="out" defaultChecked={!v.inStock} />{" "}
          {t.outOfStock}
        </label>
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
