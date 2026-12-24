import type { SupabaseClient } from "@supabase/supabase-js";

/** T-568: a shopkeeper's shop, public profile and product listings (from my_shop_market). */
export type ShopListingStatus = "draft" | "review" | "live" | "paused" | "rejected" | "removed";

export interface ShopProfile {
  readonly area: string | null;
  readonly hours: string | null;
  readonly about: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly photo_path: string | null;
  readonly show_phone: boolean;
  readonly status: "draft" | "review" | "live" | "rejected";
  readonly reject_reason: string | null;
}

export interface ShopListing {
  readonly id: string;
  readonly title: string;
  readonly details: string | null;
  readonly price_minor: number;
  readonly category_id: string | null;
  readonly stock_available: boolean;
  readonly status: ShopListingStatus;
  readonly reject_reason: string | null;
  readonly shop_item_id: string | null;
  readonly photos: readonly string[];
}

export interface MyShopMarket {
  readonly shop: {
    readonly id: string;
    readonly name: string;
    readonly city: string | null;
    readonly phone: string | null;
    readonly is_owner: boolean;
  };
  readonly profile: ShopProfile | null;
  readonly listings: readonly ShopListing[];
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly sell_price_minor: number | null;
  }[];
}

export function parseMyShopMarket(raw: unknown): MyShopMarket | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<MyShopMarket>;
  if (!r.shop || typeof r.shop.id !== "string") return null;
  return {
    shop: r.shop,
    profile: r.profile ?? null,
    listings: Array.isArray(r.listings) ? r.listings : [],
    items: Array.isArray(r.items) ? r.items : [],
  };
}

export interface PublicShop {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly area: string | null;
  readonly hours: string | null;
  readonly about: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly photo: string | null;
  readonly phone: string | null;
  readonly products: readonly {
    readonly id: string;
    readonly title: string;
    readonly details: string | null;
    readonly price_minor: number;
    readonly stock_available: boolean;
    readonly category: string | null;
    readonly photos: readonly string[];
  }[];
}

export const SHOP_PHOTO_BUCKET = "shop-photos";

/** Signed (1 hour) links for shop photos; storage policies decide what the caller may read. */
export async function shopPhotoUrls(
  supabase: SupabaseClient,
  paths: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data } = await supabase.storage.from(SHOP_PHOTO_BUCKET).createSignedUrls(unique, 3600);
  return new Map(
    (data ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])),
  );
}

/** Pakistani mobile typed as 03xx… or +92… to +92XXXXXXXXXX; empty stays empty; else null. */
export function normalisePkPhone(input: string): string | null | "" {
  const p = input.replace(/[\s-]/g, "");
  if (!p) return "";
  if (/^03\d{9}$/.test(p)) return `+92${p.slice(1)}`;
  if (/^\+923\d{9}$/.test(p)) return p;
  return null;
}
