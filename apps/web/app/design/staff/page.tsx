import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { StaffList } from "../../../components/admin/StaffList";
import { parseStaffList } from "../../../lib/staff/staff-admin";

export const metadata: Metadata = { title: "Staff (sample)", robots: { index: false } };

/** Obviously fake staff: layout only; actions need a super admin session. */
const STAFF = parseStaffList([
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Ahmed",
    email: "ahmed@example.test",
    last_sign_in: "2026-12-02T09:00:00Z",
    has_2fa: true,
    roles: [{ id: "00000000-0000-4000-8000-000000000011", role: "finance" }],
    devices: [
      {
        id: "00000000-0000-4000-8000-000000000021",
        label: "Chrome on Windows",
        last_seen: "2026-12-02T09:05:00Z",
      },
    ],
    device_limit: 3,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Sana",
    email: "sana@example.test",
    last_sign_in: null,
    has_2fa: false,
    roles: [{ id: "00000000-0000-4000-8000-000000000012", role: "rider", node: "ISB-HUB-01" }],
    devices: [],
    device_limit: 1,
  },
]);

export default function StaffSample() {
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 24 }}>
        <h1 className="rx-h2">Staff</h1>
        <StaffList staff={STAFF} canManage />
      </main>
      <SiteFooter />
    </>
  );
}
