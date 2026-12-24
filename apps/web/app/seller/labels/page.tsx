import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LabelSheet } from "../../../components/labels/LabelSheet";
import { parseAwbList, parseLabelRows } from "../../../lib/booking/labels";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Print labels", robots: { index: false } };

/** Printable labels for parcels the signed-in seller (or an admin) may see (T-058). */
export default async function LabelsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly awb?: string | string[];
    readonly lang?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const awbs = parseAwbList(sp.awb);
  const { data } = awbs.length
    ? await supabase.rpc("parcel_labels", { p_awbs: awbs })
    : { data: [] };
  return (
    <LabelSheet labels={parseLabelRows(data)} lang={lang} backHref={`/seller/book?lang=${lang}`} />
  );
}
