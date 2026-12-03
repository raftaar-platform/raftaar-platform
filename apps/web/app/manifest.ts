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
    id: "/",
    // Long-press the home-screen icon to jump straight to a work screen (T-062).
    shortcuts: [
      { name: "Rider run", short_name: "Rider", url: "/rider" },
      { name: "Hub desk", short_name: "Hub", url: "/hub" },
      { name: "Counter", short_name: "Counter", url: "/counter" },
      { name: "Track a parcel", short_name: "Track", url: "/track" },
    ],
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
