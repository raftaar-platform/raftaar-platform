"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** Buyer saves the rating (no sign-in; the link is checked in the database). */
export async function rate(fd: FormData): Promise<void> {
  const token = String(fd.get("token") ?? "");
  const lang = fd.get("lang") === "en" ? "en" : "ur";
  if (!TOKEN.test(token)) redirect("/");
  const stars = Number(fd.get("stars"));
  let r = "error";
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("rate_delivery", {
      p_token: token,
      p_stars: Number.isInteger(stars) ? stars : 0,
      p_comment: String(fd.get("comment") ?? "").slice(0, 300),
    });
    r = error ? "error" : String(data);
  } catch {
    r = "error";
  }
  redirect(`/r/${token}?lang=${lang}&r=${encodeURIComponent(r)}`);
}
