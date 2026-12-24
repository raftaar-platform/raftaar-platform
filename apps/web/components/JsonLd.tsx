import { ldJson } from "../lib/public/seo";

/** Structured data for search engines and AI answer engines. Server component. */
export function JsonLd({ data }: { readonly data: unknown }) {
  // ldJson escapes "<", so the payload cannot break out of the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />;
}
