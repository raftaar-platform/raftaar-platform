import { cancelInvite, inviteStaff, resendInvite } from "../../app/admin/actions";
import { INVITABLE_ROLES } from "../../lib/admin/admin-data";
import { type Column, DataTable } from "../ui/DataTable";
import { Field, Input } from "../ui/Field";

export interface InviteRow {
  id: string;
  email: string;
  role: string;
  created_at: string;
  accepted_at: string | null;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" });

const COLUMNS: readonly Column<InviteRow>[] = [
  {
    key: "email",
    label: "Email",
    render: (r) => <span className="rx-ltr rx-break">{r.email}</span>,
  },
  { key: "role", label: "Role", render: (r) => r.role.replace("_", " ") },
  { key: "invited", label: "Invited", render: (r) => day(r.created_at) },
  {
    key: "status",
    label: "Status",
    render: (r) =>
      r.accepted_at ? (
        `Joined ${day(r.accepted_at)}`
      ) : (
        <div className="rx-admin__cancel">
          <span>Waiting</span>
          <form action={resendInvite}>
            <input type="hidden" name="invite" value={r.id} />
            <button type="submit" className="rx-btn rx-btn--secondary rx-btn--sm">
              Resend email
            </button>
          </form>
          <form action={cancelInvite} className="rx-admin__cancel">
            <input type="hidden" name="invite" value={r.id} />
            <button type="submit" className="rx-btn rx-btn--ghost rx-btn--sm">
              Cancel invite
            </button>
          </form>
        </div>
      ),
  },
];

/** Staff invitations on the admin home: invite form, role guide and the invite list. */
export function StaffSection({ rows }: { readonly rows: readonly InviteRow[] }) {
  return (
    <section id="staff" className="rx-card rx-admin__staff">
      <h2 className="rx-h3" style={{ marginTop: 0 }}>
        Staff
      </h2>
      <p className="rx-lead" style={{ fontSize: 15 }}>
        Invite by email. We email them a sign-in link (Urdu and English); when they sign in with
        that email the role is given automatically. Admin and finance then set up two-step sign-in.
        If the email did not arrive, use Resend email (once every 10 minutes, up to 5 times) and ask
        them to check Spam.
      </p>
      <form action={inviteStaff} className="rx-admin__invite">
        <Field id="email" label="Email">
          <Input id="email" type="email" inputMode="email" autoComplete="off" required />
        </Field>
        <Field id="role" label="Role">
          <select id="role" name="role" className="rx-input" required defaultValue="admin">
            {INVITABLE_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" className="rx-btn rx-btn--primary">
          Send invite
        </button>
      </form>
      <ul className="rx-admin__roles">
        {INVITABLE_ROLES.map((r) => (
          <li key={r.value}>
            <strong>{r.label}:</strong> {r.hint}
          </li>
        ))}
      </ul>
      {rows.length ? (
        <div style={{ marginTop: 20 }}>
          <DataTable columns={COLUMNS} rows={rows} rowKey={(r) => r.id} caption="Staff invites" />
        </div>
      ) : null}
    </section>
  );
}
