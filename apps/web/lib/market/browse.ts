// T-561: public marketplace reads through market_cities / market_browse / market_listing_public.
// Safe fields only; the database decides what is visible (live listings, open categories).
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, supabaseKey } from "../supabase/config";

export type StockHint = "in_stock" | "low" | "out";

export interface MarketCity {
  readonly id: string;
  readonly name: string;
}

export interface MarketCategory {
  readonly slug: string;
  readonly name_en: string;
  readonly name_ur: string;
}

export interface MarketItem {
  readonly id: string;
  readonly title_en: string;
  readonly title_ur: string | null;
  readonly price_minor: number;
  readonly compare_at_minor: number | null;
  readonly category: string;
  readonly from_city: string;
  readonly same_city: boolean;
  readonly stock: StockHint;
}

export interface MarketProduct {
  readonly id: string;
  readonly title_en: string;
  readonly title_ur: string | null;
  readonly description_en: string | null;
  readonly description_ur: string | null;
  readonly price_minor: number;
  readonly compare_at_minor: number | null;
  readonly return_days: number;
  readonly category: MarketCategory;
  readonly shop: string;
  readonly from_city: string;
  readonly from_city_id: string;
  readonly stock: StockHint;
}

function client() {
  return createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
}

export async function marketCities(): Promise<MarketCity[] | null> {
  try {
    const { data, error } = await client().rpc("market_cities");
    return error ? null : ((data ?? []) as MarketCity[]);
  } catch {
    return null;
  }
}

export async function marketBrowse(
  city: string,
  category: string | null,
  q: string | null,
): Promise<{ items: MarketItem[]; categories: MarketCategory[] } | null> {
  try {
    const { data, error } = await client().rpc("market_browse", {
      p_city: city,
      p_category: category,
      p_q: q,
    });
    if (error || !data) return null;
    return data as { items: MarketItem[]; categories: MarketCategory[] };
  } catch {
    return null;
  }
}

export async function marketProduct(id: string): Promise<MarketProduct | null | "error"> {
  try {
    const { data, error } = await client().rpc("market_listing_public", { p_id: id });
    if (error) return "error";
    return (data as MarketProduct | null) ?? null;
  } catch {
    return "error";
  }
}
