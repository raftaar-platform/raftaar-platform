"use client";

import Link from "next/link";
import { useState } from "react";
import { addToCart, CART_MAX_QTY, type CartLine } from "@raftaar/domain";
import { CART_TEXT } from "../../lib/market/cart-text";
import { loadCart, saveCart } from "../../lib/market/cart-store";
import type { Lang } from "../../lib/market/browse-text";

/** T-562: quantity and "Add to cart" on a product page. Cart is kept in this browser. */
export function AddToCart({
  item,
  lang,
  cartHref,
}: {
  readonly item: Omit<CartLine, "qty">;
  readonly lang: Lang;
  readonly cartHref: string;
}) {
  const t = CART_TEXT[lang];
  const [qty, setQty] = useState(1);
  const [state, setState] = useState<"idle" | "added" | "other_shop" | "full" | "qty">("idle");

  const add = (replace: boolean) => {
    const current = replace ? [] : loadCart();
    const r = addToCart(current, { ...item, qty });
    if (!r.ok) {
      setState(r.reason);
      return;
    }
    saveCart(r.lines);
    setState("added");
  };

  return (
    <div className="rx-mkt-add">
      <div className="rx-mkt-add__row">
        <span className="rx-mkt-add__label" id="qty-label">
          {t.qty}
        </span>
        <div className="rx-mkt-qty" role="group" aria-labelledby="qty-label">
          <button
            type="button"
            className="rx-btn rx-btn--secondary"
            aria-label={t.less}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
          >
            −
          </button>
          <output className="rx-ltr" aria-live="polite">
            {qty}
          </output>
          <button
            type="button"
            className="rx-btn rx-btn--secondary"
            aria-label={t.more}
            onClick={() => setQty((q) => Math.min(CART_MAX_QTY, q + 1))}
          >
            +
          </button>
        </div>
      </div>
      <button
        type="button"
        className="rx-btn rx-btn--primary rx-btn--lg rx-mkt-add__go"
        onClick={() => add(false)}
      >
        {t.add}
      </button>
      {state === "added" ? (
        <p className="rx-mkt-add__msg" role="status">
          {t.added} <Link href={cartHref}>{t.viewCart}</Link>
        </p>
      ) : null}
      {state === "other_shop" ? (
        <p className="rx-mkt-add__msg" role="alert">
          {t.otherShop}{" "}
          <button type="button" className="rx-btn rx-btn--secondary" onClick={() => add(true)}>
            {t.replace}
          </button>
        </p>
      ) : null}
      {state === "full" ? (
        <p className="rx-mkt-add__msg" role="alert">
          {t.full} <Link href={cartHref}>{t.viewCart}</Link>
        </p>
      ) : null}
      {state === "qty" ? (
        <p className="rx-mkt-add__msg" role="alert">
          {t.tooMany}
        </p>
      ) : null}
    </div>
  );
}
