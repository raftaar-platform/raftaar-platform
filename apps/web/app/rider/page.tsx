import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStaffDevice } from "../../lib/staff/staff-auth";
import { OutboxSync } from "../../components/rider/OutboxSync";
import { RiderPickups } from "../../components/rider/RiderPickups";
import { RiderRun } from "../../components/rider/RiderRun";
import { RiderWallet } from "../../components/rider/RiderWallet";
import { VoiceToggle } from "../../components/rider/VoiceToggle";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { parseRun } from "../../lib/rider/rider";
import { parsePickups } from "../../lib/rider/rider-pickup";
import { parseWallet } from "../../lib/rider/rider-wallet";
import { RIDER_TEXT } from "../../lib/rider/rider-text";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = { title: "Rider", robots: { index: false } };

/** Rider app (T-112, T-063, T-066): wallet, today's seller pickups and delivery run. Works in the phone browser; can be added to the home screen. */
export default async function RiderPage({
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
  // T-126: an applicant who is not yet verified goes to the application, not the run.
  const { data: app } = await supabase.rpc("my_rider_application");
  if (app && (app as { active?: boolean }).active !== true) redirect(`/apply/rider?lang=${lang}`);
  await requireStaffDevice(supabase, "/rider");
  const [{ data }, { data: pickupData }, { data: walletData }] = await Promise.all([
    supabase.rpc("rider_my_run"),
    supabase.rpc("rider_my_pickups"),
    supabase.rpc("rider_cash_limits"),
  ]);
  // T-535: the rider's own score from buyers' ratings (shown from 10 ratings).
  const { data: rating } = await supabase.rpc("my_rider_rating");
  // T-542: the rider's name goes into the WhatsApp "on the way" message.
  const { data: me } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const rt = rating as { count?: number; average?: number | null } | null;
  const other = lang === "ur" ? "en" : "ur";
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-run"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {RIDER_TEXT[lang].title}
          </h1>
          <VoiceToggle lang={lang} />
          <Link className="rx-langswitch" lang={other} href={`/rider?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <OutboxSync lang={lang} />
        <RiderWallet lang={lang} wallet={parseWallet(walletData)} />
        {rt && (rt.count ?? 0) > 0 ? (
          <p className="rx-field__hint">
            {lang === "ur" ? "خریداروں کی ریٹنگ" : "Buyer rating"}:{" "}
            <strong className="rx-ltr">
              {typeof rt.average === "number" ? `★ ${Number(rt.average).toFixed(1)}` : "—"} (
              {rt.count})
            </strong>
            {typeof rt.average !== "number"
              ? lang === "ur"
                ? " · 10 ریٹنگز کے بعد اوسط دکھے گی"
                : " · average shows after 10 ratings"
              : null}
          </p>
        ) : null}
        <p>
          <Link className="rx-btn rx-btn--secondary" href={`/rider/local?lang=${lang}`}>
            {lang === "ur" ? "دکانوں کی فوری ڈیلیوری" : "Shop deliveries now"}
          </Link>{" "}
          <Link className="rx-btn rx-btn--secondary" href={`/rider/rewards?lang=${lang}`}>
            {lang === "ur" ? "انعامات اور پوائنٹس" : "Rewards and points"}
          </Link>{" "}
          <Link className="rx-btn rx-btn--secondary" href={`/rider/refer?lang=${lang}`}>
            {lang === "ur" ? "رائیڈر کو دعوت، Rs 1,500 کمائیں" : "Invite a rider, earn Rs 1,500"}
          </Link>
        </p>
        <RiderPickups lang={lang} pickups={parsePickups(pickupData)} />
        <RiderRun lang={lang} run={parseRun(data)} riderName={me?.full_name ?? undefined} />
      </main>
      <SiteFooter />
    </>
  );
}
