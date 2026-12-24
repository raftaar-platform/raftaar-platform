"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const MSG: Record<string, string> = {
  ok: "Done.",
  code: "Bin code: 2 to 20 capital letters, digits or dashes (e.g. A-01).",
  kind: "Choose bin or pallet.",
  exists: "That bin code already exists here.",
  not_found: "Not found.",
  not_empty: "Empty the bin before giving it to another seller.",
  seller: "Choose an active seller.",
  advance:
    "This seller's advance does not cover another bin yet. Ask finance to record the advance first.",
  sku: "Choose a product.",
  other_seller: "This bin belongs to another seller (or no seller). Assign it first.",
  qty: "Enter a quantity from 1 to 10,000.",
  reference: "Enter the seller's delivery note or return reference.",
  reason: "Write a reason (at least 5 letters).",
  not_new: "This order was already picked or cancelled.",
  short: "Not enough units on the shelf. Count the bins and tell the hub manager.",
  not_picked: "Pick the order first.",
  awb: "That tracking number is not this seller's parcel.",
  parcel_moved: "That parcel has already moved on.",
  awb_used: "That parcel is already on another order.",
};

function back(node: string, code: string): never {
  const q = new URLSearchParams({ msg: MSG[code] ?? "Could not save. Try again." });
  if (UUID.test(node)) q.set("node", node);
  redirect(`/hub/fulfilment?${q.toString()}`);
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<string> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  return error ? (error.message.includes("HUB_MANAGER_ONLY") ? "manager" : "error") : String(data);
}
MSG.manager = "Only the hub manager can correct a count.";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const id = (fd: FormData, k: string) => (UUID.test(s(fd, k)) ? s(fd, k) : null);

export async function addBin(fd: FormData): Promise<void> {
  const node = s(fd, "node");
  const r = await rpc("add_fulfilment_bin", {
    p_node: id(fd, "node"),
    p_code: s(fd, "code").trim(),
    p_kind: s(fd, "kind"),
  });
  revalidatePath("/hub/fulfilment");
  back(node, r);
}
export async function assignBin(fd: FormData): Promise<void> {
  const r = await rpc("assign_fulfilment_bin", {
    p_bin: id(fd, "bin"),
    p_seller: id(fd, "seller"),
  });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
export async function receiveStock(fd: FormData): Promise<void> {
  const qty = Number(s(fd, "qty"));
  const r = await rpc("receive_fulfilment_stock", {
    p_bin: id(fd, "bin"),
    p_sku: id(fd, "sku"),
    p_qty: Number.isInteger(qty) ? qty : 0,
    p_ref: s(fd, "ref"),
    p_is_return: s(fd, "kind") === "return",
  });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
export async function adjustStock(fd: FormData): Promise<void> {
  const qty = Number(s(fd, "counted"));
  const r = await rpc("adjust_fulfilment_stock", {
    p_bin: id(fd, "bin"),
    p_sku: id(fd, "sku"),
    p_counted: Number.isInteger(qty) ? qty : -1,
    p_reason: s(fd, "reason"),
  });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
export async function pickOrder(fd: FormData): Promise<void> {
  const r = await rpc("pick_fulfilment_order", { p_order: id(fd, "order") });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
export async function packOrder(fd: FormData): Promise<void> {
  const r = await rpc("pack_fulfilment_order", { p_order: id(fd, "order"), p_awb: s(fd, "awb") });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
export async function cancelOrder(fd: FormData): Promise<void> {
  const r = await rpc("cancel_fulfilment_order", { p_order: id(fd, "order") });
  revalidatePath("/hub/fulfilment");
  back(s(fd, "node"), r);
}
