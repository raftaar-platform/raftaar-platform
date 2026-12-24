import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LabelSheet } from "../../../components/labels/LabelSheet";
import { TEST_LABEL } from "../../../lib/counter/counter-device";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Test label", robots: { index: false } };

/** Printer check (T-059): one obviously fake label in the real label layout. */
export default async function TestLabelPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return <LabelSheet labels={[TEST_LABEL]} lang={lang} backHref={`/counter?lang=${lang}`} />;
}
