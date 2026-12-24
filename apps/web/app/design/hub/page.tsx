import type { Metadata } from "next";
import { HubDesk } from "../../../components/hub/HubDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { parseBoard } from "../../../lib/hub/hub";

export const metadata: Metadata = { title: "Hub desk (sample)", robots: { index: false } };

/** Obviously fake board: layout only; buttons cannot change anything without a staff session. */
const BOARD = parseBoard({
  node: { id: "00000000-0000-4000-8000-000000000001", code: "ISB-HUB-01", city: "Islamabad" },
  ready: [
    {
      awb: "REPK0000000018",
      state: "IN_HUB",
      attempts: 0,
      area: "House 1, Street 2, F-7/3",
      cod_minor: 350000,
    },
    {
      awb: "REPK0000000026",
      state: "ATTEMPT_FAILED",
      attempts: 1,
      area: "فلیٹ 3، بلیو ایریا",
      cod_minor: 0,
    },
  ],
  outbound: 4,
  out_for_delivery: 12,
  riders: [{ id: "00000000-0000-4000-8000-000000000002", name: "Sample Rider", out_now: 6 }],
});

export default async function HubSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "ur" ? "ur" : "en";
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <h1 className="rx-h2">Hub: ISB-HUB-01 · Islamabad</h1>
        <HubDesk lang={lang} board={BOARD} />
      </main>
      <SiteFooter />
    </>
  );
}
