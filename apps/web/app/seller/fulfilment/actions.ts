"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isPackaging } from "../../../lib/seller/fulfilment";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const MSG: Record<string, string> = {
  ok: "Saved.",
  code: "SKU code: letters, digits, dot, dash or underscore (up to 40).",
  name: "Product name: 2 to 120 letters.",
  reference: "Order reference: up to 40 letters, digits or # . _ / -",
  packaging: "Choose packaging.",
  lines: "Enter a quantity for at least one product.",
  duplicate: "You already used this order reference.",
  not_enough_stock: "Not enough stock at that hub for this order.",
  not_new: "This order is already being packed.",
  not_found: "Not found.",
};
const back = (code: string): never =>
  redirect(
    `/seller/fulfilment?${new URLSearchParams({ msg: MSG[code] ?? "Could not save. Try again." })}`,
  );

export async function saveSku(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  if (!UUID.test(seller)) back("not_found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("save_fulfilment_sku", {
    p_seller: seller,
    p_code: String(fd.get("code") ?? "").trim(),
    p_name: String(fd.get("name") ?? ""),
  });
  revalidatePath("/seller/fulfilment");
  back(error ? "error" : String(data));
}

export async function createOrder(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  const node = String(fd.get("node") ?? "");
  const packaging = String(fd.get("packaging") ?? "");
  if (!UUID.test(seller) || !UUID.test(node)) back("not_found");
  if (!isPackaging(packaging)) back("packaging");
  const lines: { sku: string; qty: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("qty:")) continue;
    const sku = k.slice(4);
    const qty = Number(String(v).trim() || "0");
    if (UUID.test(sku) && Number.isInteger(qty) && qty > 0) lines.push({ sku, qty });
  }
  if (lines.length === 0) back("lines");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("create_fulfilment_order", {
    p_seller: seller,
    p_node: node,
    p_reference: String(fd.get("reference") ?? "").trim(),
    p_packaging: packaging,
    p_lines: lines,
  });
  revalidatePath("/seller/fulfilment");
  back(error ? "error" : String(data));
}

export async function cancelOrder(fd: FormData): Promise<void> {
  const order = String(fd.get("order") ?? "");
  if (!UUID.test(order)) back("not_found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("cancel_fulfilment_order", { p_order: order });
  revalidatePath("/seller/fulfilment");
  back(error ? "error" : String(data));
}
