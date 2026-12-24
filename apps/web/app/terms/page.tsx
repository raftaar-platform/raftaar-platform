import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import { LegalPage } from "../../components/LegalPage";
import { TERMS } from "../../lib/public/legal";

export const metadata: Metadata = { ...pageMeta("/terms", TERMS.title) };

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
