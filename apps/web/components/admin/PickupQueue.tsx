import { assignPickupRider, setPickupStatus } from "../../app/admin/actions";
import { localPhone } from "../../lib/booking/labels";
import { dayLabel, type Slot } from "../../lib/booking/parcels-list";
import { PARCELS_TEXT } from "../../lib/booking/parcels-text";
import { DataTable } from "../ui/DataTable";

export interface QueueRow {
  readonly id: string;
  readonly ref: string;
  readonly seller: string;
  readonly date: string;
  readonly slot: Slot;
  readonly address: string;
  readonly phone: string | null;
  readonly note: string | null;
  readonly count: number;
  readonly status: "REQUESTED" | "SCHEDULED";
  readonly rider: string | null;
}

export interface RiderOption {
  readonly id: string;
  readonly name: string;
}

const t = PARCELS_TEXT.en;

function StepButton({
  id,
  to,
  label,
  tone,
}: {
  id: string;
  to: string;
  label: string;
  tone: "primary" | "secondary";
}) {
  return (
    <form action={setPickupStatus}>
      <input type="hidden" name="pickup" value={id} />
      <input type="hidden" name="status" value={to} />
      <button type="submit" className={`rx-btn rx-btn--${tone} rx-btn--sm`}>
        {label}
      </button>
    </form>
  );
}

function AssignRider({
  id,
  current,
  riders,
}: {
  id: string;
  current: string | null;
  riders: readonly RiderOption[];
}) {
  return (
    <form action={assignPickupRider} style={{ display: "flex", gap: 4 }}>
      <input type="hidden" name="pickup" value={id} />
      <select
        name="rider"
        className="rx-input"
        defaultValue={current ?? ""}
        required
        aria-label="Rider"
      >
        <option value="" disabled>
          Choose rider
        </option>
        {riders.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <button type="submit" className="rx-btn rx-btn--primary rx-btn--sm">
        {current ? "Change" : "Give to rider"}
      </button>
    </form>
  );
}

/**
 * Admin: open pickup requests by day and time (T-105). Give each to a rider (T-063): it then
 * shows on the rider's phone, where each parcel is scanned and the seller signs.
 */
export function PickupQueue({
  rows,
  riders,
}: {
  readonly rows: readonly QueueRow[];
  readonly riders: readonly RiderOption[];
}) {
  return (
    <section className="rx-card rx-admin__staff" id="pickups" aria-labelledby="pickups-title">
      <h2 id="pickups-title" className="rx-h3" style={{ marginTop: 0 }}>
        Pickup requests
      </h2>
      {rows.length === 0 ? (
        <p className="rx-field__hint">No open pickup requests.</p>
      ) : (
        <DataTable
          caption="Open pickup requests"
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "when",
              label: "When",
              render: (r) => (
                <>
                  <strong>{dayLabel(r.date, "en")}</strong>
                  <br />
                  {t.slots[r.slot]}
                </>
              ),
            },
            {
              key: "seller",
              label: "Seller",
              render: (r) => (
                <>
                  <strong>{r.seller}</strong>
                  <br />
                  <span className="rx-ltr">{r.ref}</span> · {t.pickupCount(r.count)}
                </>
              ),
            },
            {
              key: "where",
              label: "Address",
              render: (r) => (
                <span className="rx-break">
                  {r.address}
                  {r.phone ? (
                    <>
                      <br />
                      <a href={`tel:${r.phone}`} className="rx-ltr">
                        {localPhone(r.phone)}
                      </a>
                    </>
                  ) : null}
                  {r.note ? (
                    <>
                      <br />
                      <em>{r.note}</em>
                    </>
                  ) : null}
                </span>
              ),
            },
            {
              key: "do",
              label: "Next step",
              render: (r) => (
                <div className="rx-admin__cancel">
                  <span
                    className={`rx-chip rx-chip--${r.status === "SCHEDULED" ? "progress" : "warning"}`}
                  >
                    {t.pickupStatus[r.status]}
                  </span>
                  <AssignRider id={r.id} current={r.rider} riders={riders} />
                  {r.status === "SCHEDULED" && !r.rider ? (
                    <StepButton id={r.id} to="COLLECTED" label="Mark collected" tone="secondary" />
                  ) : null}
                  <StepButton id={r.id} to="CANCELLED" label="Cancel" tone="secondary" />
                </div>
              ),
            },
          ]}
        />
      )}
    </section>
  );
}
