# Raftaar design system (T-510)

The rules every screen follows so the whole platform looks and feels like one product.
Live gallery: `/design` (Urdu: `/design?lang=ur`). Tokens: `packages/tokens`. Parts:
`apps/web/components/ui`. Accessibility: `docs/ux/accessibility-checklist.md`.

## Principles

1. **Fast.** A tap answers within 100 ms; transitions 120–320 ms; no spinners where a
   skeleton or the last known value can show. Our promise is speed, so the UI must feel it.
2. **Readable in sunlight.** Text contrast 4.5:1 at least, key numbers 7:1; status always has a
   word, never colour alone.
3. **Urdu first, English equal.** Every screen works in both; Urdu uses the Urdu type scale
   (bigger, taller lines); numbers, AWBs and amounts stay left-to-right.
4. **Trust you can see.** Money, proof and promises are shown, not hidden: amounts with the
   breakdown, who did what and when, photo and location on delivery.
5. **One thumb.** Main actions in thumb reach on phones; targets 44 px (48 px on rider, hub
   and counter screens).
6. **One way to do one thing.** Use a part from `components/ui` before writing a new one; if a
   part is missing, add it there and to `/design`.

## Tokens (v2)

- **Colour**: brand (indigo `#2E0970`, action red `#C80600`, orange `#FF7705`), text, surfaces,
  and six status tones — neutral, info, progress, success, warning, danger — each a tested
  text/background pair. In CSS use the semantic names (`--rx-text`, `--rx-bg-card`,
  `--rx-action`, `--rx-tone-success-fg` …) rather than hex values.
- **Type**: display 40, title 28, heading 20, body 16, small 14, caption 12 (Urdu: 36/26/20/18/
  16/14 with line height 1.7–2).
- **Elevation**: 0 flat, 1 resting card, 2 sticky bars and menus, 3 dialogs.
- **Motion**: fast 120 ms, standard 200 ms, slow 320 ms; standard and exit easing; all zero
  under reduced motion.
- **Space**: 4 px grid (4, 8, 12, 16, 24, 32, 48, 64). **Radius**: 10, 14, 20, 24, pill.
- **Touch**: 44 px public, 48 px field. **Layers**: header 50, menu 60, dialog 100, toast 110.

## Next (T-510 follow-ups)

Redesign, one pull request each, using only these tokens and parts: home, track, booking,
rider run, seller dashboard. Each redesign is checked at 390 px in Urdu and English against
the accessibility checklist before review.
