"use client";

import { useEffect } from "react";

/**
 * T-171 (founder rule): whenever an error message appears anywhere (any page, any form, any
 * flow), scroll it into view so the person sees it straight away. Also scrolls to the first
 * field the browser rejects on submit. Mounted once in the root layout.
 */
export const ERROR_SELECTOR = [
  '[role="alert"]',
  ".rx-banner--danger",
  ".rx-crates__msg.is-bad",
  ".rx-bulk__errors",
  ".rx-field__error",
  ".rx-book__error",
  '[aria-invalid="true"]',
].join(",");

function reveal(el: Element) {
  const box = el.getBoundingClientRect();
  const fullyVisible = box.top >= 80 && box.bottom <= window.innerHeight;
  if (!fullyVisible) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }
}

export function ErrorFocus() {
  useEffect(() => {
    let timer = 0;
    const seen = new WeakSet<Element>();
    const check = () => {
      const errors = [...document.querySelectorAll(ERROR_SELECTOR)].filter(
        (e) =>
          !seen.has(e) &&
          (e as HTMLElement).offsetParent !== null &&
          (e.textContent ?? "").trim() !== "",
      );
      errors.forEach((e) => seen.add(e));
      const first = errors[0];
      if (first) reveal(first);
    };
    // existing errors on load (e.g. server-rendered banner) count as seen only after one check
    check();
    const mo = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 60);
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["role", "class", "aria-invalid"],
    });
    const onInvalid = (ev: Event) => {
      const el = ev.target as Element | null;
      if (el) window.setTimeout(() => reveal(el), 0);
    };
    document.addEventListener("invalid", onInvalid, true);
    return () => {
      mo.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener("invalid", onInvalid, true);
    };
  }, []);
  return null;
}
