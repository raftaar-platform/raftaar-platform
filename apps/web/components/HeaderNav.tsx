"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

export interface NavItem {
  readonly href: string;
  readonly label: string;
}

/**
 * Same-page links (the logo on the home page, "/#sellers" while on the home page) do not
 * trigger a navigation, so scroll there ourselves instead of doing nothing.
 */
function scrollIfSamePage(e: MouseEvent<HTMLAnchorElement>, href: string, pathname: string): void {
  const [path, hash] = href.split("#");
  if ((path || "/") !== pathname) return;
  e.preventDefault();
  if (hash) {
    document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${hash}`);
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (location.hash) history.replaceState(null, "", path || "/");
  }
}

/** Header logo: goes home, or back to the top when already home. */
export function HeaderLogo({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  return (
    <Link
      href="/"
      className="rx-header__logo"
      aria-label="Raftaar Express home"
      onClick={(e) => scrollIfSamePage(e, "/", pathname)}
    >
      {children}
    </Link>
  );
}

/** Desktop navigation links. */
export function HeaderLinks({ items }: { readonly items: readonly NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="rx-header__nav" aria-label="Main">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={n.href === pathname ? "page" : undefined}
          onClick={(e) => scrollIfSamePage(e, n.href, pathname)}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Mobile menu. Closes when a link is chosen, on scroll, on a tap outside, on Escape and
 * after any page change, so it never stays open over the page.
 */
export function HeaderMenu({ items }: { readonly items: readonly NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => close(), [pathname, close]);
  useEffect(() => {
    if (!open) return;
    const startY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - startY) > 8) close();
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", close);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", close);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  return (
    <div className="rx-menu" ref={ref}>
      <button
        type="button"
        className="rx-menu__toggle"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="rx-menu-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          aria-hidden="true"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#2E0970"
          strokeWidth="2"
        >
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open ? (
        <nav id="rx-menu-panel" className="rx-menu__panel" aria-label="Menu">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.href === pathname ? "page" : undefined}
              onClick={(e) => {
                scrollIfSamePage(e, n.href, pathname);
                close();
              }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
