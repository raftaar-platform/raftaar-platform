import type { Metadata, Viewport } from "next";
import { Inter, Noto_Nastaliq_Urdu, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from the visitor's browser.
const inter = Inter({ subsets: ["latin"], variable: "--rx-font-inter", display: "swap" });
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--rx-font-grotesk",
  display: "swap",
});
const urdu = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["500", "700"],
  variable: "--rx-font-nastaliq",
  display: "swap",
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
      <body>{children}</body>
    </html>
  );
}
