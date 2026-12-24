"use client";

import { useRef, useState } from "react";
import { lookupSavedBuyer } from "../../lib/booking/saved-buyer";

const PK_MOBILE = /^(\+92|0092|0)?3[0-9]{2}[\s-]?[0-9]{7}$/;

/**
 * T-541: when a full mobile number is typed, fill the buyer's name, address and city from the
 * last parcel to that number. Fields the user already typed are never overwritten.
 */
export function useSavedBuyer(opts: {
  readonly node?: string;
  readonly onCity: (city: string) => void;
  readonly onAddress?: (address: string) => void;
}) {
  const [filled, setFilled] = useState(false);
  const last = useRef("");

  const onPhone = (e: { target: HTMLInputElement }) => {
    const value = e.target.value.trim();
    const form = e.target.form;
    if (!PK_MOBILE.test(value) || value === last.current || !form) return;
    last.current = value;
    lookupSavedBuyer(value, opts.node)
      .then((b) => {
        if (!b || last.current !== value) return;
        let used = false;
        const name = form.elements.namedItem("name");
        if (name instanceof HTMLInputElement && !name.value.trim()) {
          name.value = b.name;
          used = true;
        }
        const address = form.elements.namedItem("address");
        if (address instanceof HTMLTextAreaElement && !address.value.trim()) {
          address.value = b.address;
          opts.onAddress?.(b.address);
          used = true;
        }
        const city = form.elements.namedItem("city");
        if (city instanceof HTMLSelectElement && !city.value) {
          opts.onCity(b.city);
          used = true;
        }
        setFilled(used);
      })
      .catch(() => undefined);
  };

  return { onPhone, filled };
}
