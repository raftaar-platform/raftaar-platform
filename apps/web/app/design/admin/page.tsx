import type { Metadata } from "next";
import { StaffSection } from "../../../components/admin/StaffSection";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";

export const metadata: Metadata = { title: "Admin staff (sample)", robots: { index: false } };

/** Design gallery: the admin staff section with obviously fake rows (layout check only). */
export default function AdminSample() {
  const rows = [
    {
      id: "00000000-0000-4000-8000-000000000001",
      email: "a.very.long.staff.address@example.test",
      role: "admin",
      created_at: "2026-12-01T09:00:00Z",
      accepted_at: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      email: "finance.person@example.test",
      role: "finance",
      created_at: "2026-12-01T09:00:00Z",
      accepted_at: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      email: "owner@example.test",
      role: "super_admin",
      created_at: "2026-11-30T09:00:00Z",
      accepted_at: "2026-11-30T10:00:00Z",
    },
  ];
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section rx-admin">
        <h1 className="rx-h2">Admin</h1>
        <StaffSection rows={rows} />
      </main>
      <SiteFooter />
    </>
  );
}
