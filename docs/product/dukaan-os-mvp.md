# Dukaan OS — shop software MVP (T-402)

Status: Draft for founder review (24 Dec 2026). Slice 1 of T-402 is this spec and
[ADR 0045](../adr/0045-dukaan-os-data-and-offline-sync.md). There is no code yet.

Dukaan OS is the first R2–R4 vertical recommended in `docs/research/r2-r4-verticals.md` (T-400,
PR #253). The research's reasons: it is low-risk, the counters and sellers already use our app,
and it earns money from software and delivery rather than from inventory or credit. The
research's warning still applies: Pakistan's B2B retail startups that funded stock and credit
themselves shrank or shut down. Dukaan OS holds **no stock and gives no credit**. It is software
plus our delivery network.

## Problem

Small shops keep stock, credit (udhaar) and sales on paper. They cannot see low stock, cannot
sell online without retyping their stock, and have no records a lender could use (T-400 §1).
Pakistan has over 5 million SMEs, and they receive only about 7% of private-sector credit
([Business Recorder, Dec 2023](https://www.brecorder.com/news/amp/40279155)).

## Users

| User                         | Today                                    | What Dukaan OS gives them                                         |
| ---------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| Kiryana (general store)      | Paper khata, memory for stock, cash only | Udhaar ledger with WhatsApp reminders, low-stock list, daily cash |
| Wholesale / cash-and-carry   | Bills on carbon pads, credit to shops    | Fast bills, party ledgers, purchase records, stock by unit/carton |
| Garments / cloth shop        | Sizes and colours on paper, slow seasons | Variants (size, colour), bills, sell online and ship with Raftaar |
| Our counter operators        | Already use `/counter` for parcels       | One app for their shop and their Raftaar counter                  |
| Raftaar sellers (home/small) | Book parcels in `/seller`                | Stock that drops when they book, no retyping                      |

Design for: low literacy, Urdu first, one shared Android phone, patchy internet, loadshedding.
Same rules as the rest of the platform (`docs/ux/design-system.md`, 48 px targets on field
screens, Nastaliq line height from T-539, phone check before every PR).

## Competitors (Pakistan)

| Product              | What it offers                                                    | Notes / evidence                                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easy Khata (Bazaar)  | Free digital ledger                                               | 100,000+ merchants in 400 towns within two months of launch in 2021 ([KrASIA](https://kr-asia.com/bazaar-launches-digital-ledger-app-easy-khata-100000-merchants-sign-on-in-less-than-two-months))                        |
| DigiKhata            | Ledger and cash book, paid "Pro" tier                             | Live on app stores ([App Store](https://apps.apple.com/us/app/digi-khata-pro/id6449363207))                                                                                                                               |
| Udhaar Book          | Credit ledger                                                     | Live ([App Store](https://apps.apple.com/app/1542333203))                                                                                                                                                                 |
| SnappRetail          | POS hardware, inventory, ordering, digital payments, micro-credit | Monthly fee (amount not public); raised $2.5M pre-seed to reach 1,000 stores in 13 cities by end-2024 ([TechCrunch](https://techcrunch.com/2022/09/06/snappretail-helps-pakistans-kiryanas-compete-against-supermarkets)) |
| Retailo (SaaS pivot) | Shop software after leaving distribution                          | Pivoted 2024 ([Profit](https://profit.pakistantoday.com.pk/2024/10/14/can-retailos-saas-gamble-pay-off))                                                                                                                  |
| Tajir                | Sourcing app for kiryanas                                         | Marked inactive by Y Combinator in Dec 2026 ([TechJuice](https://www.techjuice.pk/tajir-shutdown-y-combinator-inactive-profitable-claims/))                                                                               |
| Shopify POS          | Global POS with plans priced for Pakistan                         | Card-first, English/online-store first ([Shopify POS pricing, PK](https://www.shopify.com/pk-ur/pos/pricing))                                                                                                             |

**Gap we fill.** The ledger apps stop at the shop counter. None of them turns a sale into a
delivered, COD-collected parcel, or publishes live stock to a marketplace. We already run booking,
COD, payouts and counters in every pilot tehsil (T-400 §1, "Our edge").

## MVP features (in scope)

1. **Items and stock.** Item name in Urdu and English, unit (piece, kg, metre, carton with
   pieces per carton), optional size/colour variants, optional barcode, buy price, sell price,
   current stock, low-stock level. Stock changes only through the moves below; every move is
   kept.
2. **Stock in / out.** Purchase (from a supplier party), adjustment with a reason (damaged,
   expired, count correction), opening stock.
3. **Purchases.** Supplier, items, quantities, cost, paid now or on credit (supplier ledger).
4. **Sales and bills.** Fast bill screen: search or scan, quantity, price, discount, cash /
   wallet / udhaar. Bill number per shop, Urdu/English bill, **58 mm and 80 mm thermal print**
   over Bluetooth or the phone's print/share sheet, and share as an image or PDF on WhatsApp.
   Returns create a reverse sale.
5. **Low-stock alerts.** A list on the home screen and an optional daily summary notification.
6. **Cash book.** Opening cash, cash sales, cash received on udhaar, expenses, cash paid to
   suppliers, closing cash. A daily close with a counted-cash field and the difference shown.
7. **Udhaar ledger.** Customer parties with phone. Credit sales add to their balance; payments
   reduce it. One-tap WhatsApp reminder in Urdu with the balance (same `wa.me` helper as T-542).
8. **Urdu first.** Urdu is the default language, with an English switch, Nastaliq where it is
   readable, Western digits by default (matches the rest of the app), right-to-left layout.
9. **Offline first (PWA).** Everything above works with no internet and syncs later
   (ADR 0045). Installable from the browser; no Play Store needed for the pilot.
10. **Roles.** Owner, plus up to two staff with a PIN on the shared phone. Staff can bill; only
    the owner sees profit and edits prices.

**Out of scope for the MVP:** GST/FBR invoice integration (see below), payroll, multi-branch,
supplier ordering marketplace, credit or financing of any kind, hardware sales.

## Connection to Raftaar

- **Book a parcel from a sale.** On a bill, "Send by Raftaar" opens the existing booking with
  buyer name, phone, address and COD amount filled in. It uses the existing `book_parcel` path,
  the saved-buyer lookup (T-541) and the address check (T-533). No change to the parcel state
  machine, money or proof-of-delivery rules.
- **COD back into the cash book.** When the parcel is delivered and the payout lands, the shop's
  cash book shows the receipt (read from existing payout data; Dukaan OS does not move money).
- **Live stock to the marketplace (T-403).** An item can be switched "show online". Its stock
  then feeds the marketplace listing (T-560/T-561 in `docs/product/marketplace-r2.md`, PR #258).
  Online orders reserve stock in Dukaan OS the same way fulfilment reserves hub stock.
- **Counters.** A counter operator signs in once and sees both their shop (Dukaan OS) and their
  counter (`/counter`). Field sales and support run through the counters (T-301 plan, PR #257).

## FBR and sales tax (what the MVP must and must not claim)

- **Tier-1 retailers must integrate their POS with FBR.** FBR's criteria for tax year 2026
  include national or international chains, shops in air-conditioned malls, an annual electricity
  bill over Rs 1.2 million, and wholesaler-cum-retailers doing bulk import
  ([VATupdate summary of FBR list](https://www.vatupdate.com/2025/08/12/fbr-identifies-tier-1-retailers-for-enhanced-tax-compliance-in-2026);
  [FBR POS legal provisions](https://fbr.gov.pk/pos-legal-provisions/163085/163086);
  [FBR POS booklet](https://download1.fbr.gov.pk/Docs/202551615541769POSBooklet.pdf)). Our target
  shops are mostly not Tier-1, so the MVP does **not** integrate with FBR. Bills must say
  "not an FBR tax invoice" until it does.
- **Small retailers have a simplified scheme.** The government launched a Retailer Scheme App on
  19 Aug 2026 for shopkeepers to file by phone. Small retailers pay a minimum Rs 25,000 a year, or
  1% of declared turnover under the fixed-tax scheme for retail sales up to Rs 200 million, and
  participants are exempt from POS requirements and routine audits
  ([Business Recorder](https://www.brecorder.com/news/40435569)).
- **What we can offer.** A yearly turnover report (sales total by month) that a shop can use when
  declaring turnover under that scheme. We do not file for them and do not give tax advice in
  the app; the screen links to FBR's own guidance.
- **Later slice.** FBR POS integration for shops that become Tier-1 (T-574 below), only after
  checking FBR's current technical specification.

## Pricing (founder decision)

Proposal only, based on the T-400 assumptions (Rs 500/month paid tier, 8% conversion after six
months, about 5-month payback when acquired through counters):

| Plan             | Proposed price | Includes                                                                   |
| ---------------- | -------------- | -------------------------------------------------------------------------- |
| Free             | Rs 0           | 1 user, items, stock, bills, udhaar ledger, cash book, low-stock list      |
| Dukaan Pro       | Rs 500 / month | 3 users with PINs, barcode, thermal print templates, reports, online stock |
| Counter partners | Free Pro       | Raftaar counter operators get Pro while their counter is active            |

**Founder to decide:** the Pro price, whether counters get Pro free, and whether a yearly price
is offered. Free competitors set price expectations (T-400 risks), so the paid tier must sell on
delivery and online stock, not on the ledger.

## KPIs

| KPI                               | Target for the pilot (proposal)                 |
| --------------------------------- | ----------------------------------------------- |
| Shops active weekly (≥ 3 bills)   | 100 shops within 90 days of launch              |
| Bills per active shop per day     | ≥ 10                                            |
| Udhaar parties per shop           | ≥ 15 (shows real ledger use)                    |
| Sales turned into Raftaar parcels | ≥ 20 parcels per active shop per month (T-400)  |
| Free → Pro conversion             | 8% after 6 months (T-400 assumption)            |
| Sync conflicts needing a person   | < 0.5% of synced events                         |
| Bill screen time (search → print) | ≤ 20 seconds for 3 items (usability kit, T-543) |

## Phased slices (suggested task IDs)

| Slice | Task  | What                                                                         | Money or tax change?       |
| ----- | ----- | ---------------------------------------------------------------------------- | -------------------------- |
| 1     | T-402 | This spec and ADR 0045                                                       | No                         |
| 2     | T-570 | Shop, items, units, variants, stock moves; offline store and sync (ADR 0045) | No                         |
| 3     | T-571 | Sales and bills, thermal print and WhatsApp share, returns                   | No                         |
| 4     | T-572 | Udhaar ledger, WhatsApp reminders, cash book and daily close                 | No (shop's own records)    |
| 5     | T-573 | Purchases and suppliers, low-stock alerts, reports, staff PINs               | No                         |
| 6     | T-403 | "Send by Raftaar" from a bill; live stock to the marketplace                 | No (existing booking path) |
| 7     | T-575 | Dukaan Pro billing                                                           | Yes: founder decision      |
| 8     | T-574 | FBR POS integration for Tier-1 shops                                         | Yes: tax, needs research   |

Each slice ships with Urdu and English, tests, a 360 px phone check and a usability check with
at least three real shopkeepers (T-543 kit) before the next slice starts.

## Risks

- Shops stop using it when the owner gets busy (T-400). Mitigation: the bill screen must be faster
  than paper; daily WhatsApp summary keeps it in view.
- Free ledger apps already exist. Mitigation: sell on delivery, COD and online stock.
- Data loss on a shared phone. Mitigation: sync as soon as there is signal; nothing is only on
  the phone for long (ADR 0045).
- Over-promising on tax. Mitigation: wording reviewed; no tax advice; FBR links only.
