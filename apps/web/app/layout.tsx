import { OfflineNotice } from "../components/ui/OfflineNotice";
import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { JsonLd } from "../components/JsonLd";
import { ErrorFocus } from "../components/ui/ErrorFocus";
import { organizationLd, websiteLd } from "../lib/public/seo";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the visitor's browser.
const inter = Inter({ subsets: ["latin"], variable: "--rx-font-inter", display: "swap" });
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--rx-font-grotesk",
  display: "swap",
});
// Urdu letters only (Arabic-script subset, OFL licence, from @fontsource/noto-nastaliq-urdu
// 5.3.0). The unicode-range keeps English letters, digits and symbols inside Urdu text in
// Inter, so they no longer appear in the font's serif Latin (T-101).
const urdu = localFont({
  src: [
    { path: "./fonts/noto-nastaliq-urdu-arabic-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/noto-nastaliq-urdu-arabic-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--rx-font-nastaliq",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC",
    },
  ],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://raftaarexpress.pk"),
  title: { default: "Raftaar Express: your parcel, at Raftaar", template: "%s · Raftaar Express" },
  description:
    "Home pickup by the nearest verified rider, a delivery code at your door, and cash on delivery you can trust. Islamabad, Rawalpindi, Wah, Taxila, Peshawar, Multan, Rahim Yar Khan.",
  applicationName: "Raftaar Express",
  icons: { apple: "/brand/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#2E0970",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable} ${urdu.variable}`}>
      <body>
        <JsonLd data={[organizationLd(), websiteLd()]} />
        <ErrorFocus />
        <OfflineNotice />
        {children}
      </body>
    </html>
  );
}
