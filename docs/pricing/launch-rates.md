# Launch rate card (Pakistan)

## Version 2: match PostEx (founder decision, 14 Dec 2026)

Founder decision, 14 Dec 2026: "the same charges PostEx takes". Version 2 replaces the
version 1 delivery rates below for **both tiers** (walk-in and account). The COD fee rule
stays as in version 1 until the founder confirms PostEx's COD fee.

Benchmark: PostEx public calculator, October 2026, all-in (base + 35% fuel surcharge + 16%
GST): same city 0.5 kg Rs 157, 1 kg Rs 172, 2 kg Rs 345; other province Rs 274, 305, 611.
Our system has two zones, so "between cities" uses PostEx's other-province price.

| Service        | Up to 0.5 kg | 0.5–1 kg | 1–2 kg | Each kg above 2 kg |
| -------------- | ------------ | -------- | ------ | ------------------ |
| Within city    | Rs 135       | Rs 148   | Rs 297 | Rs 148             |
| Between cities | Rs 236       | Rs 263   | Rs 527 | Rs 263             |

These are before tax, so that with 16% GST from `tax_rules` the customer pays the published
all-in price (Rs 157 / 172 / 345 and Rs 274 / 305 / 611; checked with banker's rounding).
"Each kg above 2 kg" is our assumption (the 1 kg step), not a PostEx figure.

Published on raftaarexpress.pk/rates and the home page (`apps/web/lib/public/public-info.ts`).
Status: **DRAFT** until two admins load it as a new rule-set version (maker-checker) and
finance confirms the GST rate per province in `tax_rules`. Sources: storelala.com and
ismailblogger.com summaries of the PostEx calculator (Oct–Dec 2026); check postex.pk before
activating.

---

# Version 1 (superseded for delivery rates)

Founder decision, 29 Nov 2026: launch prices follow the market leaders TCS and Leopards.
Admins can change every number later through a new rule-set version (maker-checker).

Status: **DRAFT**. Two admins must review it against the official TCS and Leopards
calculators and activate it. Until then no booking can be priced.

## Rates (before tax)

| Service        | Up to 0.5 kg | 0.5–1 kg | 1–2 kg   | 2–5 kg   | Each kg above 5 kg |
| -------------- | ------------ | -------- | -------- | -------- | ------------------ |
| Within city    | Rs 300       | Rs 450   | Rs 750   | Rs 1,600 | Rs 320             |
| Between cities | Rs 400       | Rs 650   | Rs 1,150 | Rs 2,600 | Rs 520             |

These are **walk-in** rates: for customers without an account.

## Account rates: approved sellers with a COD account (T-095)

Founder decision, 30 Nov 2026: sellers with an approved COD account pay about 35% less,
close to the TCS and Leopards account (corporate) rates. Walk-in rates stay as above.

| Service        | Up to 0.5 kg | 0.5–1 kg | 1–2 kg | 2–5 kg   | Each kg above 5 kg |
| -------------- | ------------ | -------- | ------ | -------- | ------------------ |
| Within city    | Rs 200       | Rs 280   | Rs 450 | Rs 1,050 | Rs 210             |
| Between cities | Rs 260       | Rs 380   | Rs 650 | Rs 1,700 | Rs 340             |

The database picks the tier from the signed-in caller: an owner or staff member of a seller
whose account is `active` gets account rates; a pending or suspended seller, or anyone else,
gets walk-in rates. A quote never mixes tiers or falls back to the other one.

## Common to both tiers

- Cash on delivery fee: 1% of the amount collected, minimum Rs 50.
- Insurance: off (0%) until finance sets a rate.
- Tax: added on top from `tax_rules`, which finance fills from official notices.

## Market reference used (retail walk-in, 2026)

| Data point          | TCS                                  | Leopards                    |
| ------------------- | ------------------------------------ | --------------------------- |
| 0.5 kg same city    | Rs 330 incl. fuel and GST            | —                           |
| 1 kg same city      | Rs 530 incl. fuel and GST            | Rs 450 incl. fuel (Karachi) |
| 2 kg same city      | Rs 830 incl. fuel and GST            | Rs 790                      |
| 5 kg same city      | Rs 1,730 incl. fuel and GST          | Rs 1,810                    |
| 1 kg between cities | Rs 700 (Lahore–Islamabad), incl. GST | Rs 670 (Karachi–Lahore)     |
| COD fee             | about 1.5% or a flat Rs 125–200      | about 1%, minimum Rs 50     |

Our numbers sit between the two, before tax. Inter-city pilot routes are short (for
example Islamabad–Peshawar), so long-haul Karachi–Lahore prices are an upper reference.

## Sources

These are third-party summaries of the official calculators, not official rate cards.
Check the official TCS and Leopards calculators before activating.

- tcstrack.com, TCS rate calculator 2026 (same-city and Lahore–Islamabad figures).
- leopardscouriertracking.pk, Leopards calculator samples taken 4 Nov 2026.
- lcstracking.pk and anoc.pk, COD fee ranges (2026).
- anoc.pk and trackmyorder.pk, account (corporate) rate ranges, 0.5–1 kg (2026), for T-095.
