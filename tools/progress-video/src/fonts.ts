import { continueRender, delayRender, staticFile } from "remotion";

/** Bundled fonts (public/fonts, SIL OFL): renders look the same on every machine. */
const FACES: readonly (readonly [family: string, file: string, weight: string])[] = [
  ["RxInter", "fonts/Inter-ExtraBold.woff2", "800"],
  ["RxInter", "fonts/Inter-SemiBold.woff2", "600"],
  ["RxNastaliq", "fonts/NotoNastaliqUrdu-Bold.ttf", "700"],
];

let started = false;

/** Call once at start-up: holds rendering until every face is loaded. */
export function loadFonts(): void {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("Loading brand fonts");
  Promise.all(
    FACES.map(([family, file, weight]) =>
      new FontFace(family, `url(${staticFile(file)})`, { weight })
        .load()
        .then((f) => document.fonts.add(f)),
    ),
  )
    .catch((e: unknown) => console.error("Font load failed", e))
    .finally(() => continueRender(handle));
}
