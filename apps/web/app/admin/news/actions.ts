"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/;

function back(params: Record<string, string>): never {
  redirect(`/admin/news?${new URLSearchParams(params).toString()}`);
}

/** Save a news post as a draft or publish it. Text only: the site shows it as plain paragraphs. */
export async function saveNews(form: FormData): Promise<void> {
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const id = s("id");
  if ((id && !UUID.test(id)) || !SLUG.test(s("slug"))) back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_news_post", {
    p_id: id || null,
    p_slug: s("slug"),
    p_title_en: s("title_en"),
    p_title_ur: s("title_ur"),
    p_summary_en: s("summary_en"),
    p_summary_ur: s("summary_ur"),
    p_body_en: s("body_en"),
    p_body_ur: s("body_ur"),
    p_publish: form.get("publish") === "1",
  });
  back(error ? { error: "failed" } : { ok: form.get("publish") === "1" ? "published" : "draft" });
}
