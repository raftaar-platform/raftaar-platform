import type { Metadata } from "next";
import { PartnerApplyPage } from "../../../components/apply/PartnerApplyPage";

export const metadata: Metadata = { title: "Apply: hub partner", robots: { index: false } };

/** hub partner application (T-128). */
export default async function ApplyHubPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang } = await searchParams;
  return <PartnerApplyPage kind="hub" lang={lang === "en" ? "en" : "ur"} />;
}
