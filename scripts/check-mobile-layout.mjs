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
  return {
    scroll: document.documentElement.scrollWidth,
    W,
    out: out.slice(0, 5),
    urdu: urdu.slice(0, 5),
  };
};

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
let bad = 0;
for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  for (const u of await urls()) {
    for (const url of [u, `${u}${u.includes("?") ? "&" : "?"}lang=ur`]) {
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      const r = await page.evaluate(probe);
      if (r.scroll > r.W || r.out.length) {
        bad += 1;
        console.warn(`WIDER THAN ${width}px: ${url} (page ${r.scroll}px) ${r.out.join(", ")}`);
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
  console.warn(`${bad} page(s) do not fit a phone.`);
  process.exit(1);
}
console.warn(
  "All public pages fit 360 and 390 px phones in English and Urdu, with room for Urdu letters.",
);
