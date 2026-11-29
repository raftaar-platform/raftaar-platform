import type { MetadataRoute } from "next";

/** Installable web app (ADR 0006): riders and hub staff add it to the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Raftaar Express",
    short_name: "Raftaar",
    description: "Book, track and deliver parcels with Raftaar Express.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#2E0970",
    lang: "en",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/brand/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
