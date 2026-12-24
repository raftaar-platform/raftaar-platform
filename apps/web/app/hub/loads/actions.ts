"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pkLocalToIso, rupeesToMinor } from "../../../lib/hub/load-board";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const MESSAGES: Record<string, string> = {
  ok: "Done.",
  not_found: "Not found.",
  corridor_inactive: "This route is not active.",
  manifest_taken: "This manifest already has a carrier or has left.",
  already_posted: "Already on the board.",
  ceiling: "Highest fare: Rs 1 to Rs 1,000,000.",
  times: "Times: bids close in the future, before pick-up; delivery after pick-up.",
  closed: "This load is closed.",
  no_bids: "No valid bids yet.",
  not_awarded: "No winner to mark.",
  manifest_locked: "The manifest has already left.",
  contract_not_active: "The winner's contract is no longer active.",
  other_corridor: "The winner's contract is for another route.",
  trip_amount: "Bid amount problem.",
  locked: "The manifest has already left.",
};

function back(node: string, code: string): never {
  const q = new URLSearchParams({ msg: MESSAGES[code] ?? "Could not save. Try again." });
  if (UUID.test(node)) q.set("node", node);
  redirect(`/hub/loads?${q.toString()}`);
}

async function call(fn: string, args: Record<string, unknown>): Promise<string> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  return error ? "error" : String(data);
}

export async function postLoad(fd: FormData): Promise<void> {
  const node = String(fd.get("node") ?? "");
  const manifest = String(fd.get("manifest") ?? "");
  const ceiling = rupeesToMinor(String(fd.get("ceiling") ?? ""));
  const pickup = pkLocalToIso(String(fd.get("pickup") ?? ""));
  const arrive = pkLocalToIso(String(fd.get("arrive") ?? ""));
  const deadline = pkLocalToIso(String(fd.get("deadline") ?? ""));
  if (!UUID.test(manifest)) back(node, "not_found");
  if (ceiling === null) back(node, "ceiling");
  if (!pickup || !arrive || !deadline) back(node, "times");
  const r = await call("post_freight_load", {
    p_manifest: manifest,
    p_ceiling_minor: ceiling,
    p_pickup_after: pickup,
    p_arrive_by: arrive,
    p_bid_deadline: deadline,
  });
  revalidatePath("/hub/loads");
  back(node, r);
}

async function onLoad(fn: string, fd: FormData): Promise<void> {
  const node = String(fd.get("node") ?? "");
  const load = String(fd.get("load") ?? "");
  if (!UUID.test(load)) back(node, "not_found");
  const r = await call(fn, { p_load: load });
  revalidatePath("/hub/loads");
  back(node, r);
}

export async function awardLoad(fd: FormData): Promise<void> {
  await onLoad("award_freight_load", fd);
}
export async function cancelLoad(fd: FormData): Promise<void> {
  await onLoad("cancel_freight_load", fd);
}
export async function markNoShow(fd: FormData): Promise<void> {
  await onLoad("record_board_no_show", fd);
}
