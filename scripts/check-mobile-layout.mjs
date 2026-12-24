/* eslint-env node */
/* global process, console, fetch, document, getComputedStyle */
// T-530: every public page must fit a 360 px phone in English and Urdu (no sideways scroll).
// Usage: node scripts/check-mobile-layout.mjs [base-url]   (needs the playwright package)
import { chromium } from "playwright";

const base = (process.argv[2] ?? "https://raftaarexpress.pk").replace(/\/$/, "");
const WIDTHS = [360, 390];

async function urls() {
  const xml = await (await fetch(`${base}/sitemap.xml`)).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
    m[1].replace("https://raftaarexpress.pk", base),
  );
}

// Outermost elements sticking out past the viewport, ignoring clipped decoration.
const probe = () => {
  const W = document.documentElement.clientWidth;
  const clipped = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") return true;
    }
    return false;
  };
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (!r.width || (r.right <= W + 1 && r.left >= -1) || clipped(el)) continue;
    const pr = el.parentElement?.getBoundingClientRect();
    if (pr && (pr.right > W + 1 || pr.left < -1)) continue;
    out.push(
      `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} (${Math.round(r.width)}px)`,
    );
  }
  // T-539: Urdu (Nastaliq) text must have room above and below, or tall letters clip.
  const urdu = [];
  for (const el of document.querySelectorAll('[dir="rtl"] *')) {
    const own = [...el.childNodes].some(
      (n) => n.nodeType === 3 && /[\u0600-\u06FF]/.test(n.textContent ?? ""),
    );
    if (!own || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    const lh = cs.lineHeight === "normal" ? 0 : parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
    if (lh < 1.75)
      urdu.push(
        `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} (${lh.toFixed(2)})`,
      );
  }
  // T-042: tap targets at least 44 px tall (docs/ux/accessibility-checklist.md). Links inside a
  // sentence are exempt, as WCAG 2.5.8 allows.
  const small = [];
  const targets =
    'button, .rx-btn, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), header a, nav a, footer a';
  for (const el of document.querySelectorAll(targets)) {
    const r = el.getBoundingClientRect();
    if (!r.width || getComputedStyle(el).visibility === "hidden") continue;
    if (el.classList.contains("rx-sr-only")) continue; // hidden input behind a visible label
    if (r.height < 43.5)
      small.push(
        `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 20)}" (${Math.round(r.height)}px)`,
      );
  }
  // T-042: text cut off by a box too small for it (ellipsis is deliberate and allowed).
  const cut = [];
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (cs.overflowY !== "hidden" && cs.overflow !== "hidden") continue;
    if (cs.textOverflow === "ellipsis" || !el.getClientRects().length) continue;
    if (el.classList.contains("rx-sr-only") || el.clientWidth <= 1) continue; // screen-reader text
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim());
    if (own && el.scrollHeight > el.clientHeight + 2)
      cut.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`);
  }
  return {
    scroll: document.documentElement.scrollWidth,
    W,
    out: out.slice(0, 5),
    urdu: urdu.slice(0, 5),
    small: small.slice(0, 5),
    cut: cut.slice(0, 5),
  };
};

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
let bad = 0;
for (const width of WIDTHS) {
  const page = await browser.newPage({
    viewport: { width, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  for (const u of await urls()) {
    for (const url of [u, `${u}${u.includes("?") ? "&" : "?"}lang=ur`]) {
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      const r = await page.evaluate(probe);
      if (r.scroll > r.W || r.out.length) {
        bad += 1;
        console.warn(`WIDER THAN ${width}px: ${url} (page ${r.scroll}px) ${r.out.join(", ")}`);
      }
      if (r.small.length) {
        bad += 1;
        console.warn(`TAP TARGET UNDER 44px: ${url} ${r.small.join(", ")}`);
      }
      if (r.cut.length) {
        bad += 1;
        console.warn(`TEXT CUT OFF: ${url} ${r.cut.join(", ")}`);
      }
      if (r.urdu.length) {
        bad += 1;
        console.warn(`URDU LINE HEIGHT TOO TIGHT: ${url} ${r.urdu.join(", ")}`);
      }
    }
  }
  await page.close();
}
await browser.close();
if (bad) {
  console.warn(`${bad} page(s) failed the phone layout checks.`);
  process.exit(1);
}
console.warn(
  "All public pages fit 360 and 390 px phones in English and Urdu: room for Urdu letters, 44 px tap targets, no cut-off text.",
);
