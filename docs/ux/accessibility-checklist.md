# Accessibility and usability checklist (T-040)

Standard: **WCAG 2.2 level AA**, plus field rules for riders, counters and first-time phone users
in Pakistan (TRD 3.13). Every pull request that adds or changes a screen ticks the
"Accessibility" box in the PR template after going through this list.

## 1. Touch and layout

- [ ] Tap targets are at least **44 × 44 px** on public and seller screens, **48 × 48 px** on
      rider, hub and counter screens (gloves, moving vehicles). WCAG 2.2 AA minimum is 24 px; we
      go higher on purpose.
- [ ] At least 8 px between neighbouring targets.
- [ ] Works at **390 px wide** and at 200 % zoom without sideways scrolling (except tables).
- [ ] The main action is reachable with one thumb (bottom half of the screen on rider screens).

## 2. Reading and contrast (sunlight)

- [ ] Body text contrast **4.5:1**, large text (24 px, or 19 px bold) and icons **3:1**.
      Field screens aim for **7:1** on the main numbers (AWB, amount, address).
- [ ] Body text at least 16 px; Urdu (Nastaliq) at least 18 px with line height 1.9 or more.
- [ ] Colour is never the only signal: states also carry a word or icon (e.g. "Delivered ✓").
- [ ] Brand pairs that pass: white on purple #2E0970 (14:1), white on red #C80600 (6:1),
      white on orange #B34D00 (5.3:1). Do **not** put white text on orange #FF7705 (2.7:1) or
      on red #EC0702 below 18 px bold (4.6:1).

## 3. Words, icons and language

- [ ] Every action shows **icon + text**; no icon-only buttons except close (×) with an
      `aria-label`.
- [ ] Urdu screens set `lang="ur" dir="rtl"`; AWBs, phone numbers and amounts are wrapped in
      `rx-ltr` so they read left to right.
- [ ] Plain words: one idea per sentence; numbers as digits; Rs before amounts.
- [ ] A language switch is on every public and field screen.

## 4. Forms

- [ ] Every input has a visible label (placeholder is not a label) and the right `inputMode`
      (`numeric`, `tel`).
- [ ] Errors say what to do next ("Enter a fare up to Rs 30,000"), appear next to the form,
      and use `role="alert"`; success uses `role="status"`.
- [ ] Nothing is lost on an error; the typed values stay.
- [ ] No time limit shorter than 20 minutes without a warning and an extend option.

## 5. Keyboard and screen readers

- [ ] Everything works with the keyboard; focus is visible (`:focus-visible` ring).
- [ ] One `h1` per page; headings in order; landmarks (`header`, `main`, `footer`).
- [ ] Images have `alt` (empty for decoration); decorative text has `aria-hidden="true"`.
- [ ] Progress bars, toggles and menus have names (`aria-label`) and states
      (`aria-expanded`, `aria-valuenow`).

## 6. Voice prompts and low literacy

- [ ] Rider and counter screens: the key step can be heard (voice note or text-to-speech in
      Urdu) — scan result, amount to collect, next stop.
- [ ] Success and failure have distinct sounds and a vibration on scan screens.

## 7. Motion and loading

- [ ] Respects `prefers-reduced-motion`; nothing flashes more than 3 times a second.
- [ ] Works on slow 3G: the page is usable before images load; buttons disable while saving.

## How to check

1. Run the page at 390 px in Chrome DevTools, Urdu and English.
2. Run axe (DevTools extension, or `axe-core` in Playwright): **0 serious or critical**.
3. Tab through the page; then try it with TalkBack on an Android phone for field screens.

## Audit log

| Date        | Pages                                                                                                       | Result                                                                                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 24 Dec 2026 | /, /track, /rates, /cities, /join, /join/rider, /careers, /investors, /our-story, /guides, /login at 390 px | Fixed: unnamed delivery progress bar; low-contrast step note (3.7:1 → 5.8:1), live-city tag (2.7:1 → 5.3:1), founder email tile (3.7:1 → 6:1); footer links, language switch and logo raised to 44–48 px tap areas. |
