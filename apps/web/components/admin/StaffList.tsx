import type { ReactNode } from "react";
import { deactivate, reset2fa, revokeDevice, revokeRole } from "../../app/admin/staff/actions";
import { needs2fa, ROLE_LABEL, type StaffMember } from "../../lib/staff/staff-admin";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-PK", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Karachi",
      })
    : "never";

/** One small form per action; every action needs a written reason (audited in the database). */
function Act({
  action,
  name,
  value,
  label,
  danger,
}: {
  readonly action: (f: FormData) => Promise<void>;
  readonly name: string;
  readonly value: string;
  readonly label: string;
  readonly danger?: boolean;
}): ReactNode {
  return (
    <details className="rx-staff__act">
      <summary className={`rx-btn ${danger ? "rx-btn--danger" : "rx-btn--secondary"}`}>
        {label}
      </summary>
      <form action={action} className="rx-kyc__fields">
        <input type="hidden" name={name} value={value} />
        <input
          name="reason"
          className="rx-input"
          placeholder="Reason (needed)"
          minLength={3}
          maxLength={300}
          required
        />
        <button type="submit" className={`rx-btn ${danger ? "rx-btn--danger" : "rx-btn--primary"}`}>
          Confirm: {label.toLowerCase()}
        </button>
      </form>
    </details>
  );
}

export function StaffList({
  staff,
  canManage,
}: {
  readonly staff: readonly StaffMember[];
  readonly canManage: boolean;
}) {
  return (
    <div className="rx-staff">
      {staff.map((m) => (
        <section key={m.id} className="rx-card rx-staff__card" aria-label={m.name}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {m.name}
          </h2>
          <p className="rx-field__hint rx-ltr">
            {m.email ?? "no email"} · last sign-in {when(m.lastSignIn)}
          </p>
          <p>
            Two-step sign-in:{" "}
            <strong
              className={m.has2fa ? "rx-staff__ok" : needs2fa(m) ? "rx-staff__warn" : undefined}
            >
              {m.has2fa ? "set up" : needs2fa(m) ? "not set up (required)" : "not set up"}
            </strong>
          </p>
          <h3 className="rx-staff__sub">Roles</h3>
          <ul className="rx-staff__list">
            {m.roles.map((r) => (
              <li key={r.id}>
                {ROLE_LABEL[r.role] ?? r.role}
                {r.node ? ` · ${r.node}` : ""}
                {canManage ? (
                  <Act action={revokeRole} name="assignment" value={r.id} label="Remove role" />
                ) : null}
              </li>
            ))}
          </ul>
          <h3 className="rx-staff__sub">
            Devices ({m.devices.length} of {m.deviceLimit})
          </h3>
          {m.devices.length === 0 ? (
            <p className="rx-field__hint">No device registered yet.</p>
          ) : null}
          <ul className="rx-staff__list">
            {m.devices.map((d) => (
              <li key={d.id}>
                {d.label} · last used {when(d.lastSeen)}
                {canManage ? (
                  <Act action={revokeDevice} name="device" value={d.id} label="Switch off device" />
                ) : null}
              </li>
            ))}
          </ul>
          {canManage ? (
            <div className="rx-staff__row">
              {m.has2fa ? (
                <Act action={reset2fa} name="profile" value={m.id} label="Reset two-step sign-in" />
              ) : null}
              <Act
                action={deactivate}
                name="profile"
                value={m.id}
                label="Remove all staff access"
                danger
              />
            </div>
          ) : null}
        </section>
      ))}
    </div>
  );
}
