import type { Metadata } from "next";
import { pageMeta } from "../../lib/seo";
import { LegalPage } from "../../components/LegalPage";
import { PRIVACY } from "../../lib/legal";

export const metadata: Metadata = { ...pageMeta("/privacy", PRIVACY.title) };

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}
