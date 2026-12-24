import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { CONTACT, whatsapp } from "../lib/public/contact";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="rx-notfound rx-container">
        <p className="rx-notfound__code" aria-hidden="true">
          404
        </p>
        <h1>This page took a wrong turn</h1>
        <p lang="ur" dir="rtl" className="rx-urdu">
          یہ صفحہ نہیں ملا۔ نیچے سے اپنی منزل چنیں۔
        </p>
        <div className="rx-notfound__actions">
          <Link href="/" className="rx-btn rx-btn--primary">
            Home
          </Link>
          <Link href="/track" className="rx-btn">
            Track a parcel
          </Link>
          <a href={whatsapp("Hi, I need help on the Raftaar Express website.")} className="rx-btn">
            WhatsApp {CONTACT.phoneDisplay}
          </a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
