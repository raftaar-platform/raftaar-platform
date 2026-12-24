import { CONTACT } from "../../lib/public/contact";
import { GUIDES } from "../../lib/public/guides";
import { SERVED_CITIES } from "../../lib/public/seo";
import { PUBLIC_PAGES, SITE_URL } from "../../lib/public/site-map";

export const dynamic = "force-static";

/** llms.txt (llmstxt.org): a plain summary of the site for AI answer engines. */
export function GET(): Response {
  const pages = PUBLIC_PAGES.map(
    (p) => `- [${p.path}](${SITE_URL}${p.path === "/" ? "" : p.path}): ${p.description}`,
  );
  const body = [
    "# Raftaar Express",
    "",
    "> Raftaar Express (رفتار ایکسپریس) is a Pakistani courier for online sellers and individuals: home pickup by the nearest verified rider, a one-time delivery code at the door, and cash on delivery (COD) paid out to sellers with a bank slip.",
    "",
    "Live cities with pickup and drop-off points: see /cities. Islamabad city hub by end of January 2027; Sadiqabad from mid-February 2027.",
    `Live in: ${SERVED_CITIES.join(", ")}.`,
    `Contact: ${CONTACT.email}${CONTACT.phone ? `, ${CONTACT.phoneDisplay} (call or WhatsApp)` : ""}.`,
    "Founded: 22 January 2026 by Muhammad Yousuf Umar (Founder & Chairman); story at /our-story.",
    "Languages: English and Urdu.",
    "Rates: same city from Rs 157 for 0.5 kg, all charges included (see /rates).",
    "",
    "## Pages",
    "",
    ...pages,
    "",
    "## Guides",
    "",
    ...GUIDES.map((g) => `- [${g.title}](${SITE_URL}/guides/${g.slug}): ${g.description}`),
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
