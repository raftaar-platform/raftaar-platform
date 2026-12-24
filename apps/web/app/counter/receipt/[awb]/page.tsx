import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CounterReceipt } from "../../../../components/counter/CounterReceipt";
import { PrintButton } from "../../../../components/labels/PrintButton";
import { ShippingLabel } from "../../../../components/labels/ShippingLabel";
import { parseReceipt } from "../../../../lib/counter/counter-booking";
import { COUNTER_BOOKING_TEXT } from "../../../../lib/counter/counter-booking-text";
import { requireStaffDevice } from "../../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

/** Receipt + shipping label after a walk-in booking (T-060). Print gives both pages. */
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly awb: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { awb } = await params;
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = COUNTER_BOOKING_TEXT[lang];
  if (!/^RE[A-Z]{2}[0-9]{10}$/.test(awb)) notFound();
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/counter");
  const { data, error } = await supabase.rpc("counter_receipt", { p_awb: awb });
  const r = error ? null : parseReceipt(data);
  if (!r) notFound();
  const label = {
    awb: r.awb,
    service: r.service,
    bookedAt: r.paidAt,
    sellerName: `${r.senderName} (walk-in, prepaid)`,
    sellerPhone: r.senderPhone,
    originCity: r.originCity,
    receiverName: r.receiverName,
    receiverPhone: r.receiverPhone,
    receiverAddress: r.receiverAddress,
    destinationCity: r.destinationCity,
    weightGrams: r.weightG,
    codMinor: 0,
  };
  return (
    <main className="rx-labels">
      <div className="rx-labels__bar" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <div>
          <h1 className="rx-h3" style={{ margin: 0 }}>
            {t.receipt}
          </h1>
          <p className="rx-field__hint">{t.thanks}</p>
        </div>
        <div className="rx-labels__actions">
          <PrintButton>
            {t.printReceipt} + {t.printLabel}
          </PrintButton>
          <Link href={`/counter?lang=${lang}`} className="rx-btn rx-btn--secondary">
            {t.newBooking}
          </Link>
        </div>
      </div>
      <div className="rx-labels__pages">
        <CounterReceipt r={r} lang={lang} />
        <ShippingLabel label={label} />
      </div>
    </main>
  );
}
