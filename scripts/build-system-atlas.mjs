/* eslint-env node */
/* global process, console */
#!/usr/bin/env node
// Builds the System Atlas: one interactive HTML page from docs/system-map/*.md.
// Every feature page, its Mermaid flow, and a 9-dimension matrix (who, status, screens,
// database, flow, states, failure handling, KPIs, tests) across all features.
// Usage: node scripts/build-system-atlas.mjs [out.html]   (default: dist/system-atlas.html)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const dir = "docs/system-map";
const out = process.argv[2] ?? "dist/system-atlas.html";

const DIMS = [
  ["who", "Who"],
  ["status", "Status"],
  ["screens", "Screens"],
  ["database", "Database"],
  ["flow", "Flow"],
  ["states", "States"],
  ["wrong", "When things go wrong"],
  ["kpis", "KPIs"],
  ["tests", "Tests"],
];

function sections(md) {
  const out = {};
  const parts = md.split(/^## /m);
  for (const p of parts.slice(1)) {
    const nl = p.indexOf("\n");
    out[p.slice(0, nl).trim().toLowerCase()] = p.slice(nl + 1).trim();
  }
  return out;
}
const bullet = (md, label) => {
  const m = md.match(new RegExp(`^- \\*\\*${label}:\\*\\*\\s*(.+)$`, "m"));
  return m ? m[1].trim() : "";
};
const tableRows = (s) => (s ? s.split("\n").filter((l) => /^\|/.test(l)).length - 2 : 0);

const files = readdirSync(dir)
  .filter((f) => /^\d\d-.*\.md$/.test(f))
  .sort();
const features = files.map((f) => {
  const md = readFileSync(join(dir, f), "utf8");
  const s = sections(md);
  const title = (md.match(/^# (.+)$/m)?.[1] ?? f).replace(/^\d+\s+/, "");
  const flow = s["flow"] ?? "";
  return {
    id: f.replace(/\.md$/, ""),
    num: f.slice(0, 2),
    title,
    md,
    dims: {
      who: bullet(md, "Who"),
      status: bullet(md, "Status"),
      screens: s["screens"] ? `${Math.max(tableRows(s["screens"]), 0)} screens` : "",
      database: s["database"] ? `${Math.max(tableRows(s["database"]), 0)} functions / tables` : "",
      flow: /```mermaid/.test(flow) ? "Diagram" : "",
      states: (s["states"] ?? "").split("\n")[0].slice(0, 140),
      wrong: s["when things go wrong"]
        ? `${Math.max(tableRows(s["when things go wrong"]), 0)} cases`
        : "",
      kpis: (s["kpis"] ?? "").split("\n")[0].slice(0, 140),
      tests: (s["tests"] ?? "").split("\n")[0].slice(0, 140),
    },
  };
});
const readme = readFileSync(join(dir, "README.md"), "utf8");
const overview = readme.match(/```mermaid\n([\s\S]*?)```/)?.[1] ?? "";

const JOURNEY = `flowchart LR
  subgraph Book["1 Book"]
    S1[Seller portal / bulk CSV] --> BK((BOOKED))
    S2[Home pickup form] --> BK
    S3[Counter walk-in] --> BK
  end
  BK -->|buyer confirms / pins location| CF((CONFIRMED))
  subgraph First["2 First mile"]
    CF -->|rider pickup run, scan + seller sign| PK((PICKED))
    CF -->|drop at outlet counter| PK
  end
  PK -->|scan in| IH((IN_HUB))
  subgraph Line["3 Between cities"]
    IH -->|crate + seal + manifest + bilty| IT((IN_TRANSIT))
    IT -->|bus or truck| DH((DEST_HUB))
  end
  IH -->|same city| OFD
  DH -->|seal check, sort by area| OFD((OUT_FOR_DELIVERY))
  subgraph Last["4 Last mile"]
    OFD -->|code + photo + GPS| DL((DELIVERED))
    OFD -->|reason recorded| AF((ATTEMPT_FAILED))
    AF -->|retry, max 3| OFD
    AF -->|return| RTO((RTO_INITIATED)) --> RD((RTO_DELIVERED))
    OFD -->|counter collection code| DL
  end
  DL --> M[COD to hub cash desk -> bank -> ledger -> tax withheld -> seller payout T+1]`;

const MONEY = `flowchart TD
  B[Buyer pays COD at the door] --> R[Rider wallet: cash in hand, limit enforced]
  R -->|same day, receipt| CD[Hub / outlet cash desk]
  CD -->|day close, counted vs system| BANK[Company bank deposit + slip]
  BANK -->|statement matched| L[(Double-entry ledger)]
  DLV[Parcel DELIVERED] -->|fees, tax on fees| L
  DLV -->|income tax 2% ATL / 4% + sales tax 2%| WHT[WHT payable]
  WHT -->|CPR, second approver| FBR[FBR]
  L -->|net COD| PO[Seller payout: prepared -> approved by 2nd person -> paid with slip]
  MAN[Manifest ARRIVED / monthly rent] --> CP[Carrier payable] -->|2-person approval| CARR[Bus / truck operator]`;

const data = {
  features,
  dims: DIMS,
  overview,
  journey: JOURNEY,
  money: MONEY,
  built: new Date().toISOString().slice(0, 10),
};
const json = JSON.stringify(data).replace(/</g, "\\u003c");

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Raftaar Express system atlas</title>
<meta name="claude:search" content="An interactive atlas of the whole Raftaar Express delivery platform. Shows the parcel journey and money flow as diagrams, every feature with its screens, database functions, flowchart, failure handling, KPIs and tests, and a nine-dimension matrix across all features. Works like a living system map or architecture handbook.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#120a24);--ink:light-dark(#1a1230,#efeaf9);--muted:light-dark(#5b5275,#b6acd0);--brand:#2e0970;--band:light-dark(#2e0970,#1d0b45);--red:#ec0702;--or:#ff7705;--line:light-dark(#e6e0f2,#2f2450);--card:light-dark(#f6f3fc,#1b1236)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;overflow-x:clip}
h1,h2,h3{font-family:"Inter Tight",Inter,sans-serif;line-height:1.1}
a{color:inherit}pre,.scroll{overflow-x:auto}code{overflow-wrap:anywhere}html{scroll-padding-top:72px}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style></head><body>
<style>
header{background:var(--band);color:#fff;padding:28px 16px 0}
.wrap{max-width:1240px;margin:0 auto;padding:0 16px}
header h1{font-size:clamp(32px,5vw,50px);margin:0 0 8px}
header p{margin:0 0 18px;color:#d9cff2;max-width:70ch}
.stats{display:flex;gap:28px;flex-wrap:wrap;margin-bottom:20px}
.stats b{display:block;font:700 34px "Inter Tight",sans-serif;color:var(--or)}
.stats span{color:#d9cff2;font-size:14px}
nav{display:flex;gap:6px;overflow-x:auto;padding-bottom:0}
nav a{flex:none;text-decoration:none;padding:12px 16px;border-radius:12px 12px 0 0;color:#fff;font-weight:600;min-height:44px}
nav a[aria-current=page]{background:var(--bg);color:var(--ink)}
main{padding:24px 0 60px}
.view{display:none}.view.on{display:block}
.diagram{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;overflow-x:auto}
.diagram svg{max-width:none;height:auto}
.cap{color:var(--muted);font-size:14px;margin:8px 0 28px}
.feat{display:grid;grid-template-columns:280px minmax(0,1fr);gap:24px}
@media(max-width:820px){.feat{grid-template-columns:minmax(0,1fr)}}
.list{display:flex;flex-direction:column;gap:4px;max-height:75vh;overflow:auto}
.list button{all:unset;box-sizing:border-box;flex:none;cursor:pointer;padding:10px 12px;border-radius:10px;display:flex;align-items:baseline;gap:10px;line-height:1.35}
.list button:focus-visible{outline:2px solid var(--or)}
.list button[aria-pressed=true]{background:var(--brand);color:#fff}
.list small{color:var(--muted);font-weight:700}.list button[aria-pressed=true] small{color:#ffcf9e}
.doc{border:1px solid var(--line);border-radius:16px;padding:8px 22px 22px}
.doc table{border-collapse:collapse;width:100%;font-size:14px;display:block;overflow-x:auto}
.doc th,.doc td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:start;vertical-align:top}
.doc h1{font-size:30px;color:var(--brand)}:root[data-theme=dark] .doc h1{color:#c9b6ff}
.doc h2{font-size:20px;margin-top:28px;border-top:1px solid var(--line);padding-top:16px}
.doc code{background:var(--card);padding:1px 5px;border-radius:5px;font-size:13px}
.dims{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}
.dims button{font:600 14px Inter,sans-serif;padding:10px 14px;border-radius:999px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);min-height:44px;cursor:pointer}
.dims button[aria-pressed=true]{background:var(--red);border-color:var(--red);color:#fff}
table.m{border-collapse:collapse;width:100%;font-size:14px}
table.m th,table.m td{border-bottom:1px solid var(--line);padding:8px;text-align:start;vertical-align:top}
table.m td.t{font-weight:600;white-space:nowrap}
table.m tr{cursor:pointer}table.m tr:hover td{background:var(--card)}
.empty{color:var(--red);font-weight:600}
input[type=search]{font:16px Inter,sans-serif;padding:10px 14px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);width:100%;margin-bottom:10px}
footer{color:var(--muted);font-size:13px;padding:20px 0 40px}
</style>
<header><div class="wrap">
<h1>Raftaar Express system atlas</h1>
<p>Every channel, feature and rule of the platform in one place: how a parcel and its cash move, and each feature across nine dimensions.</p>
<div class="stats" id="stats"></div>
<nav id="tabs">
<a href="#journey">Parcel journey</a><a href="#money">Money flow</a><a href="#channels">Channels</a><a href="#features">Features</a><a href="#matrix">9 dimensions</a>
</nav></div></header>
<main class="wrap">
<section class="view" id="v-journey"><h2>A parcel from booking to payout</h2>
<div class="diagram" data-mmd="journey"></div><p class="cap">States are the database's parcel states; arrows are what moves a parcel on. Failures retry up to three times before returning to the seller.</p></section>
<section class="view" id="v-money"><h2>Where the cash goes</h2>
<div class="diagram" data-mmd="money"></div><p class="cap">Every rupee is posted to a double-entry ledger that cannot be edited; payouts, tax deposits and carrier payments each need a second person.</p></section>
<section class="view" id="v-channels"><h2>People, channels and platform</h2>
<div class="diagram" data-mmd="overview"></div><p class="cap">Who uses which channel, and how every channel reaches the same database rules.</p></section>
<section class="view" id="v-features"><div class="feat"><div><input type="search" id="q" placeholder="Search features" aria-label="Search features"><div class="list" id="list"></div></div><article class="doc" id="doc"></article></div></section>
<section class="view" id="v-matrix"><h2>Every feature across nine dimensions</h2>
<div class="dims" id="dims"></div>
<div class="scroll"><table class="m"><thead><tr><th>#</th><th>Feature</th><th id="dimh"></th></tr></thead><tbody id="mrows"></tbody></table></div>
<p class="cap">Pick a dimension; tap a row to open that feature. Red marks a gap to fill in the feature's map page.</p></section>
<footer>Generated from docs/system-map on <span id="built"></span> by scripts/build-system-atlas.mjs. Diagrams render with Mermaid.</footer>
</main>
<script id="data" type="application/json">${json}</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js"></script>
<script>
{
const D = JSON.parse(document.getElementById("data").textContent);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dark = () => document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
mermaid.initialize({ startOnLoad: false, theme: dark() ? "dark" : "default", securityLevel: "strict", flowchart: { htmlLabels: false, useMaxWidth: false } });
let n = 0;
async function draw(el, src) {
  try { const { svg } = await mermaid.render("m" + n++, src); el.innerHTML = svg; }
  catch (e) { el.textContent = src; }
}
$("built").textContent = D.built;
const screens = D.features.reduce((a, f) => a + (parseInt(f.dims.screens) || 0), 0);
const fns = D.features.reduce((a, f) => a + (parseInt(f.dims.database) || 0), 0);
$("stats").innerHTML = [[D.features.length, "features"], [screens, "screens"], [fns, "database functions and tables"], [9, "dimensions each"]].map(([v, l]) => "<div><b>" + v + "</b><span>" + l + "</span></div>").join("");
const drawn = {};
function drawFixed(view) {
  if (drawn[view]) return; drawn[view] = 1;
  document.querySelectorAll("#v-" + view + " [data-mmd]").forEach((el) => draw(el, D[el.dataset.mmd]));
}
let cur = D.features[0].id;
function list() {
  const q = $("q").value.toLowerCase();
  $("list").innerHTML = D.features.filter((f) => !q || (f.title + f.md).toLowerCase().includes(q)).map((f) =>
    '<button type="button" data-id="' + f.id + '" aria-pressed="' + (f.id === cur) + '"><small>' + f.num + "</small><span>" + esc(f.title) + "</span></button>").join("");
}
async function openFeature(id) {
  const f = D.features.find((x) => x.id === id) || D.features[0];
  cur = f.id; list();
  const doc = $("doc");
  doc.innerHTML = marked.parse(f.md.replace(/\\]\\(\\.\\/[^)]*\\)/g, "]"), { mangle: false, headerIds: false });
  doc.querySelectorAll("a").forEach((a) => a.removeAttribute("href"));
  for (const c of doc.querySelectorAll("code.language-mermaid")) {
    const box = document.createElement("div"); box.className = "diagram";
    c.parentElement.replaceWith(box); await draw(box, c.textContent);
  }
}
let dim = "status";
function matrix() {
  $("dims").innerHTML = D.dims.map(([k, l]) => '<button type="button" data-d="' + k + '" aria-pressed="' + (k === dim) + '">' + l + "</button>").join("");
  $("dimh").textContent = D.dims.find((d) => d[0] === dim)[1];
  $("mrows").innerHTML = D.features.map((f) => {
    const v = (f.dims[dim] || "").replace(/\\x60/g, "");
    return '<tr data-id="' + f.id + '"><td>' + f.num + '</td><td class="t">' + esc(f.title) + "</td><td" + (v ? ">" + esc(v) : ' class="empty">missing') + "</td></tr>";
  }).join("");
}
function route() {
  const h = location.hash.slice(1);
  const view = ["journey", "money", "channels", "features", "matrix"].includes(h) ? h : D.features.some((f) => f.id === h) ? "features" : "journey";
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + view));
  document.querySelectorAll("#tabs a").forEach((a) => { if (a.getAttribute("href") === "#" + view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (view === "features") openFeature(D.features.some((f) => f.id === h) ? h : cur);
  else if (view === "matrix") matrix();
  else drawFixed(view);
}
$("q").addEventListener("input", list);
$("list").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) location.hash = b.dataset.id; });
$("dims").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { dim = b.dataset.d; matrix(); } });
$("mrows").addEventListener("click", (e) => { const r = e.target.closest("tr"); if (r) location.hash = r.dataset.id; });
addEventListener("hashchange", route);
addEventListener("claude:export", (e) => e.detail.setRows("#mrows", D.features.map((f) => Object.fromEntries([["#", f.num], ["Feature", f.title], ...D.dims.map(([k, l]) => [l, f.dims[k] || "missing"])]))));
route();
}
</script>
</body></html>
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.warn(`System atlas: ${features.length} features -> ${out}`);
