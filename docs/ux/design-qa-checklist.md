# Design QA checklist (T-042)

Every built screen passes this list in **English and Urdu, at 360 px**, before its phase gate.
Automatic checks run nightly on every public page (`.github/workflows/mobile-layout.yml`,
`scripts/check-mobile-layout.mjs`); signed-in screens are checked by hand with sample data
before the PR is opened.

## Automatic (fail the nightly run)

| Check                 | Rule                                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| Fits the phone        | No sideways scroll at 360 and 390 px.                                                               |
| Room for Urdu letters | Urdu (Nastaliq) text line height at least 1.75 (T-539).                                             |
| Tap targets           | Buttons, fields, menu, header and footer links at least 44 px tall. Links in a sentence are exempt. |
| No cut-off text       | No text clipped by a box that hides overflow (deliberate "…" ellipsis allowed).                     |

## By hand (each screen, both languages)

- [ ] Spacing follows the 4 px grid; headings, fields and buttons line up (docs/ux/design-system.md).
- [ ] Urdu reads right to left; numbers, tracking numbers and phone numbers stay left to right.
- [ ] Empty state: says what will appear here and the next step (`EmptyRow`, T-042 #227).
- [ ] Loading state: page skeleton, no blank screen (`PageLoading`, T-042 #224).
- [ ] Error state: plain message and a way out (`Banner`, `error.tsx`).
- [ ] Offline: offline notice shows; nothing is lost on reconnect (`OfflineNotice`, #224).
- [ ] Contrast at least 4.5:1 for text (docs/ux/accessibility-checklist.md).
- [ ] Field screens (rider, hub, counter): targets 48 px, works one-handed.

## Log

| Date        | Screens                                                                                                                                                                               | Result                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 24 Dec 2026 | All 39 public pages, English and Urdu, 360 px                                                                                                                                         | Tap-target and cut-off-text checks added. Fixed: home story step buttons (24 → 44 px), social links on contact and investors (30 → 44 px).                                             |
| 24 Dec 2026 | Signed-in screens with sample data (/design: seller, bulk, book, parcels, payouts, complaints, buyer, counter, rider, hub, labels, staff, admin, edit-parcel), EN + UR, 360 px, touch | Fixed: seller menu items 42 → 44 px; small buttons 36 → 44 px on touch screens (admin invites, tables). Rider, hub and counter passed. Only the intentional type-scale sample remains. |
| 24 Dec 2026 | /admin/ratings (sample data, 360 px)                                                                                                                                                  | Passed; Urdu buyer comments shown in Nastaliq, right to left.                                                                                                                          |
| 24 Dec 2026 | Signed-in Urdu forms (seller onboarding)                                                                                                                                              | Fixed in T-539 (#239): line height for labels, hints, buttons, chips, tables.                                                                                                          |
