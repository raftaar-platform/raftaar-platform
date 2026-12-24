"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

export interface KeyState {
  readonly key: string | null;
  readonly error: string | null;
}

/** Make a key; it is returned to the page once and never stored in plain form. */
export async function createKey(_: KeyState, fd: FormData): Promise<KeyState> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) return { key: null, error: "Could not find your shop." };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("create_seller_api_key", {
    p_seller: seller,
    p_name: String(fd.get("name") ?? ""),
  });
  revalidatePath("/seller/api");
  if (error) {
    const code = error.message.split(/[^A-Z_]/)[0] ?? "";
    const msg: Record<string, string> = {
      OWNER_ONLY: "Only the shop owner can make keys.",
      SELLER_NOT_APPROVED: "Keys are available once your shop is approved.",
      NAME_REQUIRED: "Give the key a name (2–60 letters), e.g. “My website”.",
      TOO_MANY_KEYS: "You already have 5 keys. Revoke one first.",
    };
    return { key: null, error: msg[code] ?? "Could not make a key. Try again." };
  }
  return { key: String((data as { key: string }).key), error: null };
}

export async function revokeKey(fd: FormData): Promise<void> {
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) return;
  const supabase = await supabaseServer();
  await supabase.rpc("revoke_seller_api_key", { p_key: id });
  revalidatePath("/seller/api");
}

export interface HookState {
  readonly secret: string | null;
  readonly error: string | null;
}

/** Set the webhook URL; the signing secret is returned once (T-302 slice 2). */
export async function setWebhook(_: HookState, fd: FormData): Promise<HookState> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) return { secret: null, error: "Could not find your shop." };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("set_seller_webhook", {
    p_seller: seller,
    p_url: String(fd.get("url") ?? ""),
  });
  revalidatePath("/seller/api");
  if (error) {
    return {
      secret: null,
      error: error.message.startsWith("URL_NOT_ALLOWED")
        ? "Use a public https address, e.g. https://myshop.pk/raftaar-webhook."
        : error.message.startsWith("OWNER_ONLY")
          ? "Only the shop owner can set the webhook."
          : "Could not save. Try again.",
    };
  }
  return { secret: String((data as { secret: string }).secret), error: null };
}

export async function disableWebhook(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) return;
  const supabase = await supabaseServer();
  await supabase.rpc("disable_seller_webhook", { p_seller: seller });
  revalidatePath("/seller/api");
}
