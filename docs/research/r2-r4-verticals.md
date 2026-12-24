# R2–R4 verticals: market research, competitors and unit economics (T-400)

Status: research only, 24 Dec 2026. Nothing here is built. Build order is a recommendation for the
founder to decide after the pilot gate (T-205).

**How to read this.** Every market figure links to its source. Figures under _Unit economics_ are
**assumptions** for planning, not facts; each is labelled. Several sources are 2021–2024; where a
number may be stale, it says so. Rs figures use Rs 280 = US$1 (assumption).

## Summary and recommended order

| #   | Vertical                                   | Capital need   | Fit with Raftaar network                       | Main risk                                 | Order   |
| --- | ------------------------------------------ | -------------- | ---------------------------------------------- | ----------------------------------------- | ------- |
| 1   | Dukaan OS (shop software, T-402/T-403)     | Low            | Counters and sellers already use our app       | Free ledger apps; low willingness to pay  | **1st** |
| 2   | Bus and air ticketing via partners (T-407) | Low            | Counters in tehsils sell tickets over the desk | Thin margins (2–3%)                       | **2nd** |
| 3   | Marketplace + city warehouses (T-304)      | Medium         | Our delivery, COD and fulfilment (T-307/308)   | Competing with Daraz; stock risk          | **3rd** |
| 4   | B2B wholesale / sourcing, murabaha (T-405) | High           | Route density into retailers; COD trust        | Capital and credit losses; sector history | **4th** |
| 5   | Agri marketplace (T-406)                   | Medium         | Rural counters, linehaul on bus routes         | Mandi system, quality disputes            | **5th** |
| 6   | Export / import facilitation (T-408)       | Low (referral) | Seller base wanting to export                  | Low volume, compliance                    | **6th** |

The logic: start where we can earn with software and the counter network we already run (1, 2),
then use the fulfilment we are building for the marketplace (3), and only take on balance-sheet
risk (4, 5) with a bank or Islamic-finance partner carrying the money.

## Lessons from the sector (read first)

- Pakistan's B2B retail startups raised heavily and then shrank. Jugnu shut down in 2023, Retailo
  closed distribution, and Dastgyr laid off about 85% of staff; the three had raised
  [$161.4 million together](https://profit.pakistantoday.com.pk/2024/02/12/b2b-startups-shut-shop-or-iscale-down-bazaar-too-struggles-to-tide-over-current-crisis).
- Bazaar closed two verticals and cut about 20% of its non-core team, citing import limits,
  currency swings and patchy supply; large distributors still dominate shop supply
  ([Profit, Feb 2024](https://profit.pakistantoday.com.pk/2024/02/12/b2b-startups-shut-shop-or-iscale-down-bazaar-too-struggles-to-tide-over-current-crisis)).
- Retailo pivoted to software after logistics proved harder than expected
  ([Profit, Oct 2024](https://profit.pakistantoday.com.pk/2024/10/14/can-retailos-saas-gamble-pay-off)).
- Tajir (about $18.9 million raised) was marked inactive by Y Combinator in December 2026, though a
  founder had claimed profitability and 22,000+ retailers months earlier
  ([TechJuice](https://www.techjuice.pk/tajir-shutdown-y-combinator-inactive-profitable-claims/)).
- Agritech: no single agritech funding round was reported in Pakistan in 2023, and Farmdar moved
  from selling to farmers to selling through mills and processors because direct-to-farmer lacked
  unit economics ([ProPakistani](https://propakistani.pk/2024/05/06/banking-pakistans-agriculture-and-the-discussing-state-of-agritech-with-farmdar-exclusive/amp/)).

**Takeaway for Raftaar:** avoid funding inventory and credit ourselves; earn fees on software,
delivery, fulfilment and partner transactions; grow only where the delivery network already makes
money.

## 1. Dukaan OS — shop software (T-402, T-403)

**Problem.** Small shops keep stock, credit (udhaar) and sales on paper. They cannot see low stock,
cannot sell online without retyping stock, and have no records a lender can use.

**Target users.** Kiryana, cloth, mobile-accessory and hardware shops in tehsil towns; our counter
operators (many are shops); sellers who already book with us.

**Market size.**

- Pakistan has over 5 million SMEs, which receive about 7% of private-sector credit
  ([Business Recorder, Dec 2023](https://www.brecorder.com/news/amp/40279155)).
- Bazaar describes its market as about 800,000 retailers
  ([Profit](https://profit.pakistantoday.com.pk/2024/02/12/b2b-startups-shut-shop-or-iscale-down-bazaar-too-struggles-to-tide-over-current-crisis)).
- Retail is an estimated 18.2% of GDP, and e-commerce sales were an estimated $7.7 billion in 2024
  ([Gulf News](https://gulfnews.com/gn-focus/pakistans-retail-sector-a-dynamic-force-with-untapped-potential-amidst-digital-evolution-1.500483289)).

**Competitors.**

| Competitor           | What it offers                           | Status / evidence                                                                                                                                                                           |
| -------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easy Khata (Bazaar)  | Free digital ledger                      | 100,000+ merchants in 400 towns a month after launch in 2021 ([KrASIA](https://kr-asia.com/bazaar-launches-digital-ledger-app-easy-khata-100000-merchants-sign-on-in-less-than-two-months)) |
| DigiKhata            | Ledger, cash book; paid "Pro" tier       | Live on app stores ([App Store](https://apps.apple.com/us/app/digi-khata-pro/id6449363207))                                                                                                 |
| Udhaar Book          | Credit ledger                            | Live ([App Store](https://apps.apple.com/app/1542333203))                                                                                                                                   |
| Retailo (SaaS pivot) | Shop software after leaving distribution | Pivoted 2024 ([Profit](https://profit.pakistantoday.com.pk/2024/10/14/can-retailos-saas-gamble-pay-off))                                                                                    |

**Our edge.** Ledger apps stop at the shop. Dukaan OS connects stock to the Raftaar marketplace
(T-403), to booking and COD, and to payouts the shop already trusts. Counters give us a
face-to-face sales and support channel in every tehsil.

**Revenue model.** Free tier (ledger, stock, bills). Paid tier for multi-user, barcode, online
publishing and reports. Bigger money later from marketplace orders and delivery fees.

**Unit economics (assumptions).**

| Item                                   | Assumption                               |
| -------------------------------------- | ---------------------------------------- |
| Paid tier price                        | Rs 500 / month                           |
| Free → paid conversion after 6 months  | 8%                                       |
| Hosting + support per paid shop        | Rs 120 / month                           |
| Field acquisition cost per paid shop   | Rs 2,000 (via counters)                  |
| Payback                                | about 5 months                           |
| Extra delivery revenue per active shop | 20 parcels/month × Rs 30 margin = Rs 600 |

**Risks.** Free competitors set price expectations; shops churn when the owner stops using it;
offline use is required (we already have offline-first patterns from the rider app).

## 2. Bus and air ticketing via partners (T-407)

**Problem.** In tehsil towns, people buy bus tickets at terminals and air tickets from agents;
online booking needs cards or wallets many do not use.

**Target users.** Walk-in customers at our counters; sellers and staff travelling; bus operators
we already ship with on linehaul.

**Market size.**

- Bus tickets in Pakistan: about **$66.3 million revenue in 2024**, projected $86.7 million by 2029;
  online share projected at 31% by 2029 ([Statista](https://statista.com/outlook/mmo/shared-mobility/bus-tickets/pakistan)).
- Travel market about $3 billion with about 3% booked online (2018 figure, likely higher now)
  ([TechJuice](https://www.techjuice.pk/sastaticket-pk-raises-1-5-million-series-a-round-led-by-gobi-partners)).

**Competitors.**

| Competitor                      | What it offers                                     | Evidence                                                                                                                                                                                                                                               |
| ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bookme                          | Bus, flights, cinema, events; 25+ payment partners | About 15 million users; $20M GMV target; net margins 2–3% in Pakistan ([Profit, Sep 2025](https://profit.pakistantoday.com.pk/2025/09/22/bookme-takes-big-leap-with-20-million-revenue-target-and-acquisition-talks-at-over-100mn-price-tag-underway)) |
| Sastaticket                     | Flights, bus, hotels                               | Series A $1.5M (2018) ([TechJuice](https://www.techjuice.pk/sastaticket-pk-raises-1-5-million-series-a-round-led-by-gobi-partners))                                                                                                                    |
| Operators' own apps / terminals | Direct sales                                       | —                                                                                                                                                                                                                                                      |

**Our edge.** We do not need our own inventory: we resell through a partner API (Bookme or
operators) at our counters, collecting cash over the desk, which online players cannot do. Bus
operators already know us from linehaul.

**Revenue model.** Commission share from the partner per ticket; optional counter service fee.

**Unit economics (assumptions).**

| Item                        | Assumption                                       |
| --------------------------- | ------------------------------------------------ |
| Average bus ticket          | Rs 2,500                                         |
| Our share per ticket        | 3% = Rs 75 (in line with the 2–3% margins above) |
| Counter share               | Rs 25                                            |
| Tickets per counter per day | 5                                                |
| Net per counter per month   | 5 × 30 × Rs 50 = Rs 7,500                        |

**Risks.** Margins are thin; partner terms can change; cash handling at counters (reuse our existing counter cash
controls).

## 3. Marketplace + city warehouses (T-304)

**Problem.** Small sellers cannot hold stock in other cities, so delivery is slow and returns are
high; buyers in small towns get fewer choices.

**Target users.** Our sellers (home businesses, Shopify/WooCommerce stores), Dukaan OS shops,
buyers in pilot cities.

**Market size.** E-commerce sales an estimated $7.7 billion in 2024, growing about 17% a year to
2027 ([Gulf News](https://gulfnews.com/gn-focus/pakistans-retail-sector-a-dynamic-force-with-untapped-potential-amidst-digital-evolution-1.500483289)).
Delivery volumes: PostEx reported about 4 million deliveries a month after buying CallCourier
([Profit, Jul 2024](https://profit.pakistantoday.com.pk/2024/07/01/postexs-acquisition-of-callcourier-has-propelled-them-to-the-top-of-the-logistics-market-in-pakistan-whats-next/)).

**Competitors.**

| Competitor          | What it offers                     | Evidence                                                                                                                                                                                                                        |
| ------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daraz               | Largest marketplace, own logistics | (no recent public figures found)                                                                                                                                                                                                |
| PostEx              | Delivery + COD financing (NBFC)    | About $21M annualised revenue, says profitable ([Profit](https://profit.pakistantoday.com.pk/2024/07/01/postexs-acquisition-of-callcourier-has-propelled-them-to-the-top-of-the-logistics-market-in-pakistan-whats-next/))      |
| TCS, Leopards, Trax | Courier + some fulfilment          | About 18.4% share each for TCS and Leopards in 2023 ([Profit](https://profit.pakistantoday.com.pk/2024/07/01/postexs-acquisition-of-callcourier-has-propelled-them-to-the-top-of-the-logistics-market-in-pakistan-whats-next/)) |
| Swyft               | Courier                            | Shut down ([Profit](https://profit.pakistantoday.com.pk/2024/07/01/postexs-acquisition-of-callcourier-has-propelled-them-to-the-top-of-the-logistics-market-in-pakistan-whats-next/))                                           |

**Our edge.** Fulfilment pricing and the COD-funded fee model are already approved
([t307-seller-fulfilment.md](t307-seller-fulfilment.md)); city hubs exist; same-day local delivery
from a city warehouse beats Daraz on speed in our cities. Sellers keep their own brand and stock.

**Revenue model.** Marketplace commission, fulfilment fees (storage, pick-pack), delivery fees.

**Unit economics (assumptions).**

| Item                         | Assumption                         |
| ---------------------------- | ---------------------------------- |
| Average order value          | Rs 2,500                           |
| Commission                   | 5% = Rs 125                        |
| Delivery margin              | Rs 40                              |
| Fulfilment margin            | Rs 25                              |
| Payment/COD cost             | Rs 25                              |
| Contribution per order       | Rs 165                             |
| Marketing cost per new buyer | Rs 300, paid back on the 2nd order |

**Risks.** Daraz's scale and ad budgets; fake orders and returns (reuse COD risk rules); warehouse
rent before volume (start inside existing hubs).

## 4. B2B wholesale and sourcing, murabaha model (T-405)

**Problem.** Shops need stock on credit; SMEs get about 7% of private credit
([Business Recorder](https://www.brecorder.com/news/amp/40279155)).

**Target users.** Kiryana and small retailers on our routes; Dukaan OS shops with sales history.

**Market and competitors.** See _Lessons_ above: Bazaar, Dastgyr, Retailo, Jugnu and Tajir tried
B2B supply with mixed to poor results, against entrenched distributors
([Profit](https://profit.pakistantoday.com.pk/2024/02/12/b2b-startups-shut-shop-or-iscale-down-bazaar-too-struggles-to-tide-over-current-crisis)).
Islamic finance partners are entering adjacent areas, for example KissanPay by Kissan Gudam and aik
by BankIslami for agri financing
([ProPakistani, Oct 2026](https://propakistani.pk/2026/10/08/kissan-gudam-aik-by-bankislami-launch-kissanpay-pakistans-first-shariah-compliant-agri-fintech-platform/)).

**Our edge.** We know each shop's real sales (Dukaan OS) and deliver on routes already paid for by
parcel volume, so the extra cost of carrying stock is low. Murabaha (cost-plus sale with
possession) suits Shariah-conscious shopkeepers.

**Revenue model.** Murabaha mark-up carried by a partner bank; we earn sourcing and delivery fees
and a servicing fee. **We should not lend from our own balance sheet.**

**Unit economics (assumptions).**

| Item                            | Assumption    |
| ------------------------------- | ------------- |
| Order size                      | Rs 50,000     |
| Mark-up (bank's, 30 days)       | 2.5%          |
| Our sourcing + delivery fee     | 1.5% = Rs 750 |
| Delivery cost on existing route | Rs 250        |
| Default rate the bank prices    | 2%            |
| Our contribution per order      | about Rs 500  |

**Risks.** The sector's history; credit losses; Shariah compliance needs a Shariah adviser and
real possession before sale; distributor retaliation.

## 5. Agri marketplace (T-406)

**Problem.** Farmers sell at harvest at low prices through commission agents and lose produce after
harvest.

**Target users.** Farmers and small traders around our tehsil counters (Rahim Yar Khan district
first), processors and city buyers.

**Market size.**

- Agriculture was 23.5% of GDP and employed over 37% of the labour force in FY2025
  ([Economic Survey 2024–25](https://www.finance.gov.pk/survey/chapter_25/2_Agriculture.pdf)).
- An estimated 20–40% of crops are lost after harvest, up to about Rs 3.5 trillion (SECP chairman,
  Oct 2026; method not stated) ([ProPakistani](https://propakistani.pk/2026/10/15/farmers-lose-rs-3-5-trillion-after-harvest/)).

**Competitors.**

| Competitor             | Model                                         | Evidence                                                                                                                                                                               |
| ---------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kissan Gudam + aik     | Warehousing + Shariah financing against stock | Launched Oct 2026 ([ProPakistani](https://propakistani.pk/2026/10/08/kissan-gudam-aik-by-bankislami-launch-kissanpay-pakistans-first-shariah-compliant-agri-fintech-platform/))        |
| Farmdar                | Satellite analytics sold B2B2C via mills      | 100,000+ farmers registered (2024) ([ProPakistani](https://propakistani.pk/2024/05/06/banking-pakistans-agriculture-and-the-discussing-state-of-agritech-with-farmdar-exclusive/amp/)) |
| ~100 agritech startups | Various                                       | Same source                                                                                                                                                                            |

**Our edge.** Rural counters and bus linehaul can move small lots of high-value produce (dates,
mangoes, kinnow, spices) to city buyers; COD gives buyers trust.

**Revenue model.** Listing is free; commission on matched sales; delivery fees. Partner with a
warehouse-receipt provider rather than building storage.

**Unit economics (assumptions).**

| Item                  | Assumption                             |
| --------------------- | -------------------------------------- |
| Lot size (city buyer) | 20 kg at Rs 400/kg = Rs 8,000          |
| Commission            | 4% = Rs 320                            |
| Delivery margin       | Rs 150                                 |
| Quality dispute rate  | 5%, cost Rs 1,000 each = Rs 50 per lot |
| Contribution per lot  | about Rs 420                           |

**Risks.** Grading disputes, perishability, mandi politics, seasonality. Farmdar's experience says
sell through agribusinesses, not farmer by farmer.

## 6. Export and import facilitation (T-408)

**Problem.** Small sellers want to export (handicrafts, textiles, food) but do not know forwarders,
customs or documents.

**Market size.** Goods exports were $32.1 billion and imports $58.4 billion in FY2024-25
([APP](https://www.app.com.pk/?p=1020739)).

**Competitors.** Freight forwarders, customs agents and courier export desks (TCS, DHL); no clear
small-seller platform found in this research.

**Our edge.** Our sellers already trust us with COD and payouts; we can aggregate small shipments at
hubs and hand them to partner forwarders.

**Revenue model.** Referral and handling fee per shipment; partners do the regulated work.

**Unit economics (assumptions).** Handling fee Rs 1,500 per export parcel, partner pays 10% of
freight as referral; break-even at about 40 shipments a month to cover one trained hub person.

**Risks.** Low volume, customs and export-licence compliance, foreign payment collection.

## What would change this order

- A bank or Islamic-finance partner offering to carry credit → move B2B (4) up.
- Bookme or an operator declining API resale → move ticketing (2) down.
- Pilot gate data showing high repeat sellers in a city → start the marketplace (3) there first.

## Next steps (for the founder to approve)

1. Approve the order above, or change it.
2. If approved, add Dukaan OS discovery interviews with 10 counter shops to T-041's test round.
3. Open partner talks: Bookme (ticketing API), one Islamic bank (murabaha), one warehouse-receipt
   provider (agri).
