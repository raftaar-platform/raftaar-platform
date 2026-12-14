import { CONTACT } from "../../lib/contact";
import { SERVED_CITIES } from "../../lib/seo";
import { PUBLIC_PAGES, SITE_URL } from "../../lib/site-map";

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
    "Launch: Islamabad and Rawalpindi hub by end of January 2027; Sadiqabad from mid-February 2027.",
    `Network being built in: ${SERVED_CITIES.join(", ")}.`,
    `Contact: ${CONTACT.email}${CONTACT.phone ? `, ${CONTACT.phoneDisplay} (call or WhatsApp)` : ""}.`,
    "Languages: English and Urdu.",
    "Rates: same city from Rs 157 for 0.5 kg, all charges included (see /rates).",
    "",
    "## Pages",
    "",
    ...pages,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
