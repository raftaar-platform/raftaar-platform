"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

export async function disconnectShopify(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) return;
  const supabase = await supabaseServer();
  await supabase.rpc("disconnect_shopify", { p_seller: seller });
  revalidatePath("/seller/shopify");
}
