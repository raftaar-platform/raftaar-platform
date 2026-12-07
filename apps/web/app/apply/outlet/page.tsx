import type { Metadata } from "next";
import { PartnerApplyPage } from "../../../components/apply/PartnerApplyPage";

export const metadata: Metadata = { title: "Apply: outlet partner", robots: { index: false } };

/** outlet partner application (T-127). */
export default async function ApplyOutletPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang } = await searchParams;
  return <PartnerApplyPage kind="outlet" lang={lang === "en" ? "en" : "ur"} />;
}
