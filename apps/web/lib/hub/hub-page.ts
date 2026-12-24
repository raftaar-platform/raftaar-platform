import { notFound, redirect } from "next/navigation";
import { requireStaffDevice } from "../staff/staff-auth";
import { supabaseServer } from "../supabase/server";

export interface HubNode {
  readonly id: string;
  readonly code: string;
  readonly city: string;
  readonly type?: string;
}

/** First value of a search param (Next gives string | string[] | undefined). */
export const firstParam = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

/**
 * The opening every hub screen shares: signed-in staff on a registered device, the hubs they
 * work at, and the hub chosen with ?node= (first hub by default). 404 if they work at none.
 */
export async function openHubPage(path: string, nodeParam: string | string[] | undefined) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, path);
  const { data } = await supabase.rpc("my_hub_nodes");
  const nodes = (data ?? []) as HubNode[];
  const chosen = nodes.find((n) => n.id === firstParam(nodeParam)) ?? nodes[0];
  if (!chosen) notFound();
  return { supabase, user, nodes, chosen };
}
