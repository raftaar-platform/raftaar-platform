import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { EditParcel } from "../../../../components/seller/EditParcel";
import { SellerNav } from "../../../../components/seller/SellerNav";
import { parseHistory } from "../../../../lib/booking/edit-parcel";
import { EDIT_TEXT } from "../../../../lib/booking/edit-parcel-text";
import { supabaseServer } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Parcel", robots: { index: false } };

/** Change or cancel one booking before pickup (T-057). The database checks ownership and state. */
export default async function ParcelEditPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly awb: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { awb } = await params;
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = EDIT_TEXT[lang];
  if (!/^RE[A-Z]{2}[0-9]{10}$/.test(awb)) notFound();
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data, error }, { data: cityData }] = await Promise.all([
    supabase.rpc("seller_parcel_history", { p_awb: awb }),
    supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
  ]);
  const history = error ? null : parseHistory(data);
  if (!history) notFound();
  const cities = (cityData ?? []) as { id: string; name: string }[];

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <SellerNav lang={lang} active="parcels" />
        <p>
          <Link href={`/seller/parcels?lang=${lang}`} className="rx-link">
            {t.back}
          </Link>
        </p>
        <h1 className="rx-h2">
          <span className="rx-ltr" dir="ltr">
            {t.title(history.awb)}
          </span>
        </h1>
        <EditParcel lang={lang} history={history} cities={cities} />
      </main>
      <SiteFooter />
    </>
  );
}
