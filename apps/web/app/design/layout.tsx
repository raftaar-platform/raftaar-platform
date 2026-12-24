import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { staffMfaStatus } from "../../lib/staff/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Screen samples (T-168): only signed-in office staff who passed 2FA may see them. Everyone
 * else gets a plain 404, so the internal screens are not visible to the public.
 */
export default async function DesignLayout({ children }: { readonly children: ReactNode }) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || (await staffMfaStatus(supabase)) !== "verified") notFound();
  return <>{children}</>;
}
