import { SiteHeader } from "../SiteChrome";

/**
 * Shown at once while a signed-in screen loads its data (T-042). Pakistani mobile data is often
 * slow; a blank screen after a tap makes people tap again. Grey blocks in the shape of a page,
 * plus a short bilingual line for screen readers and anyone who reads it.
 */
export function PageLoading({ rows = 3 }: { readonly rows?: number }) {
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-loading"
        aria-busy="true"
        style={{ paddingTop: 32 }}
      >
        <p className="rx-loading__text" role="status">
          <span>Loading…</span> <span lang="ur">لوڈ ہو رہا ہے…</span>
        </p>
        <div className="rx-skel rx-skel--title" />
        <div className="rx-skel rx-skel--line" />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="rx-skel rx-skel--card" />
        ))}
      </main>
    </>
  );
}
