import type { Metadata } from "next";
import type { ParcelState } from "@raftaar/domain";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DataTable } from "../../components/ui/DataTable";
import { Dialog } from "../../components/ui/Dialog";
import { Banner, Toast } from "../../components/ui/Feedback";
import { Field, Input, Select } from "../../components/ui/Field";
import { StatusChip } from "../../components/ui/StatusChip";
import { TrackForm } from "../../components/ui/TrackForm";
import { STATUS } from "../../lib/status";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

interface Row {
  readonly awb: string;
  readonly city: string;
  readonly state: ParcelState;
  readonly cod: string;
}
// Obviously fake sample rows (CLAUDE.md: no real customer data).
const ROWS: readonly Row[] = [
  { awb: "REPK0000000018", city: "Rawalpindi", state: "OUT_FOR_DELIVERY", cod: "Rs 2,450" },
  { awb: "REPK0000000026", city: "Multan", state: "DELIVERED", cod: "Rs 1,200" },
  { awb: "REPK0000000034", city: "Peshawar", state: "CONFIRMED", cod: "—" },
];

export default function DesignPage() {
  const states = Object.keys(STATUS) as ParcelState[];
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ display: "grid", gap: 32 }}>
        <div>
          <h1 className="rx-h2">Design system</h1>
          <p className="rx-lead">
            Every screen is built from these parts, so the whole app looks and behaves the same.
          </p>
        </div>

        <Card title="Buttons">
          <div className="rx-pills">
            <Button>Primary</Button>
            <Button variant="brand">Book a pickup</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="danger">Cancel parcel</Button>
            <Button variant="ghost">Ghost</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>

        <div className="rx-grid" style={{ ["--rx-min" as string]: "300px" }}>
          <Card title="Form fields">
            <div style={{ display: "grid", gap: 16 }}>
              <Field id="d-name" label="Receiver name" hint="As written on their CNIC.">
                <Input id="d-name" placeholder="Ahmed" describedBy="d-name-hint" />
              </Field>
              <Field id="d-phone" label="Phone" error="Enter an 11-digit number like 03001234567.">
                <Input
                  id="d-phone"
                  type="tel"
                  inputMode="tel"
                  invalid
                  describedBy="d-phone-error"
                />
              </Field>
              <Field id="d-city" label="City">
                <Select
                  id="d-city"
                  options={[
                    { value: "ISB", label: "Islamabad" },
                    { value: "RWP", label: "Rawalpindi" },
                    { value: "MUX", label: "Multan" },
                  ]}
                />
              </Field>
            </div>
          </Card>
          <Card title="Tracking box">
            <TrackForm />
          </Card>
        </div>

        <Card title="Parcel status">
          <div className="rx-pills">
            {states.map((s) => (
              <StatusChip key={s} state={s} />
            ))}
          </div>
          <div className="rx-pills" style={{ marginTop: 16 }}>
            {states.slice(0, 6).map((s) => (
              <StatusChip key={s} state={s} lang="ur" />
            ))}
          </div>
        </Card>

        <Card title="Messages">
          <div style={{ display: "grid", gap: 12 }}>
            <Banner tone="info">Pickup requested. A rider will accept it shortly.</Banner>
            <Banner tone="success">COD payout sent. Bank slip attached.</Banner>
            <Banner tone="warning" action={<Button variant="secondary">Upload now</Button>}>
              Your driving licence expires in 7 days.
            </Banner>
            <Banner tone="danger">
              The delivery code didn&apos;t match. Please ask the receiver again.
            </Banner>
            <div>
              <Toast>Saved</Toast>
            </div>
            <div>
              <Dialog openLabel="Open a dialog" title="Cancel this pickup?">
                The rider has not left yet, so there is no charge.
              </Dialog>
            </div>
          </div>
        </Card>

        <div>
          <h2 className="rx-card__title">Table (becomes cards on phones)</h2>
          <DataTable
            caption="Sample parcels"
            rows={ROWS}
            rowKey={(r) => r.awb}
            columns={[
              { key: "awb", label: "Tracking no.", render: (r) => <strong>{r.awb}</strong> },
              { key: "city", label: "Destination", render: (r) => r.city },
              { key: "state", label: "Status", render: (r) => <StatusChip state={r.state} /> },
              { key: "cod", label: "COD", align: "right", render: (r) => r.cod },
            ]}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
