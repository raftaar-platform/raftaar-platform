import { setPickupStatus } from "../../app/admin/actions";
import { localPhone } from "../../lib/labels";
import { dayLabel, type Slot } from "../../lib/parcels-list";
import { PARCELS_TEXT } from "../../lib/parcels-text";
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

/** Admin: open pickup requests by day and time. Asked → Rider planned → Collected (T-105). */
export function PickupQueue({ rows }: { readonly rows: readonly QueueRow[] }) {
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
                  {r.status === "REQUESTED" ? (
                    <StepButton id={r.id} to="SCHEDULED" label="Plan rider" tone="primary" />
                  ) : (
                    <StepButton id={r.id} to="COLLECTED" label="Mark collected" tone="primary" />
                  )}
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
