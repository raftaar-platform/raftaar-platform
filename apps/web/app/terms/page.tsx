import type { Metadata } from "next";
import { pageMeta } from "../../lib/seo";
import { LegalPage } from "../../components/LegalPage";
import { TERMS } from "../../lib/legal";

export const metadata: Metadata = { ...pageMeta("/terms", TERMS.title) };

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
