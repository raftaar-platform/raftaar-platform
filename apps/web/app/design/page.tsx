import type { Metadata } from "next";
import type { ParcelState } from "@raftaar/domain";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DataTable } from "../../components/ui/DataTable";
import { Foundations } from "../../components/ui/Foundations";
import { Dialog } from "../../components/ui/Dialog";
import { Banner, Toast } from "../../components/ui/Feedback";
import { Field, Input, Select } from "../../components/ui/Field";
import { StatusChip } from "../../components/ui/StatusChip";
import { TrackForm } from "../../components/ui/TrackForm";
import { STATUS } from "../../lib/shared/status";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

interface Row {
  readonly awb: string;
  readonly city: { readonly en: string; readonly ur: string };
  readonly state: ParcelState;
  readonly cod: string;
}
// Obviously fake sample rows (CLAUDE.md: no real customer data).
const ROWS: readonly Row[] = [
  {
    awb: "REPK4829135708",
    city: { en: "Rawalpindi", ur: "راولپنڈی" },
    state: "OUT_FOR_DELIVERY",
    cod: "Rs 2,450",
  },
  {
    awb: "REPK7310264953",
    city: { en: "Multan", ur: "ملتان" },
    state: "DELIVERED",
    cod: "Rs 1,200",
  },
  { awb: "REPK5068831427", city: { en: "Peshawar", ur: "پشاور" }, state: "CONFIRMED", cod: "—" },
];

const T = {
  en: {
    title: "Design system",
    lead: "Every screen is built from these parts, so the whole app looks and behaves the same.",
    switchTo: "اردو میں دیکھیں",
    buttons: "Buttons",
    b: ["Primary", "Book a pickup", "Secondary", "Cancel parcel", "Ghost", "Disabled"],
    fields: "Form fields",
    name: "Receiver name",
    nameHint: "As written on their CNIC.",
    namePh: "Ahmed",
    phone: "Phone",
    phoneErr: "Enter an 11-digit number like 03001234567.",
    city: "City",
    cities: ["Islamabad", "Rawalpindi", "Multan"],
    track: "Tracking box",
    status: "Parcel status",
    messages: "Messages",
    m: [
      "Pickup requested. A rider will accept it shortly.",
      "COD payout sent. Bank slip attached.",
      "Your driving licence expires in 7 days.",
      "The delivery code didn't match. Please ask the receiver again.",
    ],
    upload: "Upload now",
    saved: "Saved",
    dialogOpen: "Open a dialog",
    dialogTitle: "Cancel this pickup?",
    dialogBody: "The rider has not left yet, so there is no charge.",
    close: "Close",
    table: "Table (becomes cards on phones)",
    cols: ["Tracking no.", "Destination", "Status", "COD"],
  },
  ur: {
    title: "ڈیزائن سسٹم",
    lead: "ہر اسکرین انہی حصوں سے بنتی ہے، اس لیے پوری ایپ ایک جیسی نظر آتی اور چلتی ہے۔",
    switchTo: "View in English",
    buttons: "بٹن",
    b: ["بنیادی", "پک اپ بک کریں", "ثانوی", "پارسل منسوخ کریں", "سادہ", "غیر فعال"],
    fields: "فارم کے خانے",
    name: "وصول کنندہ کا نام",
    nameHint: "جیسا شناختی کارڈ پر لکھا ہے۔",
    namePh: "احمد",
    phone: "فون",
    phoneErr: "11 ہندسوں کا نمبر لکھیں، جیسے 03001234567۔",
    city: "شہر",
    cities: ["اسلام آباد", "راولپنڈی", "ملتان"],
    track: "ٹریکنگ خانہ",
    status: "پارسل کی صورتحال",
    messages: "پیغامات",
    m: [
      "پک اپ کی درخواست بھیج دی گئی۔ رائیڈر جلد قبول کرے گا۔",
      "COD کی ادائیگی بھیج دی گئی۔ بینک سلپ ساتھ ہے۔",
      "آپ کے ڈرائیونگ لائسنس کی میعاد 7 دن میں ختم ہو رہی ہے۔",
      "ڈیلیوری کوڈ نہیں ملا۔ براہ کرم وصول کنندہ سے دوبارہ پوچھیں۔",
    ],
    upload: "ابھی اپلوڈ کریں",
    saved: "محفوظ ہو گیا",
    dialogOpen: "ڈائیلاگ کھولیں",
    dialogTitle: "یہ پک اپ منسوخ کریں؟",
    dialogBody: "رائیڈر ابھی روانہ نہیں ہوا، اس لیے کوئی چارج نہیں۔",
    close: "بند کریں",
    table: "ٹیبل (فون پر کارڈ بن جاتا ہے)",
    cols: ["ٹریکنگ نمبر", "منزل", "صورتحال", "COD"],
  },
} as const;

interface DesignPageProps {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}

export default async function DesignPage({ searchParams }: DesignPageProps) {
  const { lang: raw } = await searchParams;
  const lang = raw === "ur" ? "ur" : "en";
  const t = T[lang];
  const states = Object.keys(STATUS) as ParcelState[];
  const [b1, b2, b3, b4, b5, b6] = t.b;
  const [m1, m2, m3, m4] = t.m;
  const [c1, c2, c3] = t.cities;
  const [h1, h2, h3, h4] = t.cols;
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ display: "grid", gap: 32 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div>
          <h1 className="rx-h2">{t.title}</h1>
          <p className="rx-lead">{t.lead}</p>
          <p>
            <Link href={lang === "ur" ? "/design" : "/design?lang=ur"}>{t.switchTo}</Link>
          </p>
        </div>

        <Foundations lang={lang} />

        <Card title={t.buttons}>
          <div className="rx-pills">
            <Button>{b1}</Button>
            <Button variant="brand">{b2}</Button>
            <Button variant="secondary">{b3}</Button>
            <Button variant="danger">{b4}</Button>
            <Button variant="ghost">{b5}</Button>
            <Button disabled>{b6}</Button>
          </div>
        </Card>

        <div className="rx-grid" style={{ ["--rx-min" as string]: "300px" }}>
          <Card title={t.fields}>
            <div style={{ display: "grid", gap: 16 }}>
              <Field id="d-name" label={t.name} hint={t.nameHint}>
                <Input id="d-name" placeholder={t.namePh} describedBy="d-name-hint" />
              </Field>
              <Field id="d-phone" label={t.phone} error={t.phoneErr}>
                <Input
                  id="d-phone"
                  type="tel"
                  inputMode="tel"
                  invalid
                  describedBy="d-phone-error"
                />
              </Field>
              <Field id="d-city" label={t.city}>
                <Select
                  id="d-city"
                  options={[
                    { value: "ISB", label: c1 },
                    { value: "RWP", label: c2 },
                    { value: "MUX", label: c3 },
                  ]}
                />
              </Field>
            </div>
          </Card>
          <Card title={t.track}>
            <TrackForm lang={lang} />
          </Card>
        </div>

        <Card title={t.status}>
          <div className="rx-pills">
            {states.map((s) => (
              <StatusChip key={s} state={s} lang={lang} />
            ))}
          </div>
        </Card>

        <Card title={t.messages}>
          <div style={{ display: "grid", gap: 12 }}>
            <Banner tone="info">{m1}</Banner>
            <Banner tone="success">{m2}</Banner>
            <Banner tone="warning" action={<Button variant="secondary">{t.upload}</Button>}>
              {m3}
            </Banner>
            <Banner tone="danger">{m4}</Banner>
            <div>
              <Toast>{t.saved}</Toast>
            </div>
            <div>
              <Dialog openLabel={t.dialogOpen} title={t.dialogTitle} closeLabel={t.close}>
                {t.dialogBody}
              </Dialog>
            </div>
          </div>
        </Card>

        <div>
          <h2 className="rx-card__title">{t.table}</h2>
          <DataTable
            caption={t.table}
            rows={ROWS}
            rowKey={(r) => r.awb}
            columns={[
              { key: "awb", label: h1, render: (r) => <strong className="rx-ltr">{r.awb}</strong> },
              { key: "city", label: h2, render: (r) => r.city[lang] },
              {
                key: "state",
                label: h3,
                render: (r) => <StatusChip state={r.state} lang={lang} />,
              },
              {
                key: "cod",
                label: h4,
                align: "end",
                render: (r) => <span className="rx-ltr">{r.cod}</span>,
              },
            ]}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
