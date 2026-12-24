# apps/web/styles

All site styling, split from the old single `globals.css` (3,659 lines) into ordered files.
`app/globals.css` loads the design tokens first, then these files **in number order** — a
later file wins when two rules tie, so keep new rules in the file for their screen and add a
new numbered file at the end rather than inserting in the middle.

| File                               | Screens                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| 01-foundation                      | Base, motion, buttons, fields, tracking box, cards, banners, tables               |
| 02-site-layout                     | Header, hero, sections, footer line, Urdu right-to-left                           |
| 03-seller-dashboard-tracking-login | Seller dashboard, public tracking, sign-in switch                                 |
| 04-investors-leadership            | Investors page, status tags, leadership cards                                     |
| 05-auth-signup-legal               | Sign-in, seller sign-up and KYC, legal and 404, staff two-step, Urdu type         |
| 06-contact-admin-home              | Contact page, application number, admin home                                      |
| 07-booking-labels                  | Seller booking, bulk booking, admin on phones, shipping labels                    |
| 08-seller-pages                    | Seller parcels, pickups, settings, COD and payouts, complaints                    |
| 09-hub-rider-counter               | Hub desk, rider run, buyer link, edit booking, staff, counter, jobs, rider wallet |
| 10-home-public-pages               | Home story, public info pages, rider road and counter, Urdu readability           |
| 11-kpi-investor-card               | KPI dashboard, investor founder card                                              |
| 12-rewards                         | Rewards badges, streak and challenges (T-075)                                     |
| 13-market-checkout                 | Marketplace add to cart, cart and cash-on-delivery checkout (T-562)               |

Colours, spacing and type come from `packages/tokens` (`--rx-*` variables); use them instead
of new hex values. Accessibility rules: `docs/ux/accessibility-checklist.md`.
