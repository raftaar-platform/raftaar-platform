import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { saveNews } from "./actions";

export const metadata: Metadata = { title: "Newsroom admin", robots: { index: false } };

interface Post {
  id: string;
  slug: string;
  title_en: string;
  title_ur: string;
  summary_en: string;
  summary_ur: string;
  body_en: string;
  body_ur: string;
  status: string;
  published_at: string | null;
}

const MESSAGES: Record<string, string> = {
  published: "Published. It is live on /newsroom.",
  draft: "Saved as a draft (not public).",
  bad_request: "Web address must be lower-case letters, numbers and dashes.",
  failed: "Could not save. Titles need 3+ letters, summaries 10+, body 10+ in both languages.",
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

function PostForm({ p }: { readonly p?: Post }) {
  return (
    <form action={saveNews} className="rx-kyc__form">
      <input type="hidden" name="id" value={p?.id ?? ""} />
      <label className="rx-field">
        <span>Web address (e.g. raftaar-launch)</span>
        <input
          name="slug"
          className="rx-input rx-ltr"
          dir="ltr"
          defaultValue={p?.slug}
          required
          pattern="[a-z0-9][a-z0-9-]{2,79}"
        />
      </label>
      <label className="rx-field">
        <span>Title (English)</span>
        <input
          name="title_en"
          className="rx-input"
          defaultValue={p?.title_en}
          required
          minLength={3}
          maxLength={160}
        />
      </label>
      <label className="rx-field">
        <span>Title (Urdu)</span>
        <input
          name="title_ur"
          className="rx-input"
          dir="rtl"
          defaultValue={p?.title_ur}
          required
          minLength={3}
          maxLength={160}
        />
      </label>
      <label className="rx-field">
        <span>Short summary (English)</span>
        <textarea
          name="summary_en"
          className="rx-input"
          rows={2}
          defaultValue={p?.summary_en}
          required
          minLength={10}
          maxLength={400}
        />
      </label>
      <label className="rx-field">
        <span>Short summary (Urdu)</span>
        <textarea
          name="summary_ur"
          className="rx-input"
          dir="rtl"
          rows={2}
          defaultValue={p?.summary_ur}
          required
          minLength={10}
          maxLength={400}
        />
      </label>
      <label className="rx-field">
        <span>Full text (English). Leave a blank line between paragraphs.</span>
        <textarea
          name="body_en"
          className="rx-input"
          rows={8}
          defaultValue={p?.body_en}
          required
          minLength={10}
        />
      </label>
      <label className="rx-field">
        <span>Full text (Urdu)</span>
        <textarea
          name="body_ur"
          className="rx-input"
          dir="rtl"
          rows={8}
          defaultValue={p?.body_ur}
          required
          minLength={10}
        />
      </label>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button type="submit" name="publish" value="1" className="rx-btn rx-btn--primary">
          Publish
        </button>
        <button type="submit" name="publish" value="0" className="rx-btn rx-btn--secondary">
          {p?.status === "PUBLISHED" ? "Unpublish (back to draft)" : "Save draft"}
        </button>
      </div>
    </form>
  );
}

/** Newsroom admin: write, publish or unpublish news posts. */
export default async function NewsAdminPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/news");
  const { data } = await supabase
    .from("news_posts")
    .select("*")
    .order("updated_at", { ascending: false });
  const posts = (data ?? []) as Post[];
  const sp = await searchParams;
  const key = one(sp.ok) || one(sp.error);
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p style={{ margin: 0 }}>
          <Link href="/admin">← Admin home</Link> · <Link href="/newsroom">View newsroom</Link>
        </p>
        <h1 className="rx-h2">Newsroom</h1>
        {MESSAGES[key] ? (
          <Banner tone={one(sp.error) ? "danger" : "success"}>{MESSAGES[key]}</Banner>
        ) : null}
        <details className="rx-card" open={posts.length === 0} style={{ marginTop: 12 }}>
          <summary>
            <strong>+ Write a news post</strong>
          </summary>
          <PostForm />
        </details>
        {posts.map((p) => (
          <details key={p.id} className="rx-card" style={{ marginTop: 12 }}>
            <summary>
              <strong>{p.title_en}</strong> · {p.status === "PUBLISHED" ? "Published" : "Draft"}
            </summary>
            <PostForm p={p} />
          </details>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
