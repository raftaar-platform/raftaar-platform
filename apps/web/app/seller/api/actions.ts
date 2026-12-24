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
