import type { Metadata } from "next";
import { LegalPage } from "../../components/LegalPage";
import { TERMS } from "../../lib/legal";

export const metadata: Metadata = {
  title: TERMS.title,
  description: TERMS.summary,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
