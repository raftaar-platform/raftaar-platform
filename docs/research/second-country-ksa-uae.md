# Second country readiness: Saudi Arabia and UAE (T-305, slice 1)

Research date: 24 December 2026. Every fact links to its source. Lines marked
**Assumption** are our planning estimates, not sourced facts. This is research for a decision,
not legal or tax advice; a licensed adviser in each country must confirm before we commit money.

## 1. Summary

- **Both markets need a local licence before we deliver a single parcel.** Saudi Arabia's
  parcel sector is regulated by the Transport General Authority (TGA)
  ([Arabian Business](https://arabianbusiness.com/industries/transport/saudi-arabais-tga-sets-sar-5000-fine-for-parcel-delivery-violations)).
  In the UAE, Emirates Post Group licenses all courier companies, for AED 100,000 plus VAT, and
  its own page says the owner must be a UAE national
  ([Emirates Post](https://emiratespost.ae/all-services/courier-license)).
- **E-invoicing is mandatory or about to be.** Saudi ZATCA phase 2 has reached taxpayers with
  more than SAR 187,500 of VAT revenue, integration due 1 February 2027
  ([KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/saudi-arabia-e-invoicing-mandatory-for-taxpayers-with-revenue-above-sar-187500.html)).
  UAE e-invoicing starts 1 January 2027 for large companies and 1 July 2027 for everyone else
  ([KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-uae-phased-implementation-of-e-invoicing-beginning-january-1-2027.html)).
- **Cash is shrinking.** In Saudi Arabia, e-payments were 85% of retail payments in 2025, up
  from 79% in 2024 ([SAMA](https://www.sama.gov.sa/en-us/mediacenter/news/pages/news-1139.aspx)).
  Our COD-first model must become card and wallet first, with COD as an option.
- **Our database cannot sit in the Gulf today.** Supabase lists no Middle East region; Mumbai is
  the nearest ([Supabase regions](https://supabase.com/docs/guides/platform/regions)). Neither
  law forbids transfer outright, but both put conditions on it (section 5).
- **The diaspora is large and already pays us in spirit.** Pakistanis in Saudi Arabia sent
  USD 9.78 billion and in the UAE USD 8.80 billion home in 2025-26
  ([Khaleej Times](https://www.khaleejtimes.com/business/overseas-pakistanis-send-record-416-billion-remittances-saudi-uae-lead)),
  and 530,256 Pakistani workers went to Saudi Arabia in 2025 alone
  ([Business Recorder](https://www.brecorder.com/news/40402334)).

Recommendation: do **not** launch our own domestic delivery in either country yet. Start with a
cross-border, partner-delivered product for the diaspora (phase A below), which needs far less
licensing, and decide on a domestic licence only after volume proves it.

## 2. Licensing

### Saudi Arabia

| Point                                                                                                                              | Source                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TGA regulates parcel delivery under the Postal Law and its implementing regulation; violations carry fines from SAR 5,000.         | [Arabian Business](https://arabianbusiness.com/industries/transport/saudi-arabais-tga-sets-sar-5000-fine-for-parcel-delivery-violations)                                                                                                                                                            |
| Since 1 January 2026, carriers may not accept or carry a shipment without a Saudi **National Address**; fines SAR 5,000 to 50,000. | [Saudi Gazette](https://cdn.saudigazette.com.sa/article/657863/SAUDI-ARABIA/National-address-becomes-mandatory-for-receiving-parcel-shipments-from-Jan-1)                                                                                                                                           |
| Carriers must deliver to the place chosen at checkout; complaints unresolved in 5 working days go to TGA.                          | [Arabian Business](https://arabianbusiness.com/industries/transport/saudi-arabais-tga-sets-sar-5000-fine-for-parcel-delivery-violations)                                                                                                                                                            |
| Implementing Regulation of the Postal Law and the parcels-delivery regulation (with amendments) are the governing texts.           | [Qanoniah: Postal Law regulation](https://qanoniah.com/en/File/EdJG8m4pa1LVAGjogr2bq5W60-Implementing-Regulation-of-the-Postal-Law), [Qanoniah: parcels amendment](https://qanoniah.com/en/File/BEDqA4JMjko8gArnaV0p3X9gN-Amendment-Regulation-of-Parcels-Delivery-by-Postal-Regulatory-Commission) |

**Assumption:** a foreign-owned company needs a MISA investment licence plus a TGA parcel
licence; timelines of 3 to 6 months. To be confirmed with a Saudi adviser.

### UAE

| Point                                                                                                                                     | Source                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| All courier companies must be licensed by Emirates Post Group; fee AED 100,000 + 5% VAT; 20 working days; owner listed as a UAE national. | [Emirates Post](https://emiratespost.ae/all-services/courier-license)                                        |
| Dubai cut postal licensing from 12 steps to 3 through Invest in Dubai.                                                                    | [WAM](https://www.wam.ae/en/article/c37voty-dubai-cuts-postal-licensing-steps-from-three)                    |
| Free zones (for example Meydan) offer parcel and courier activities as company setups.                                                    | [Meydan Free Zone](https://www.meydanfz.ae/activity-hub/setup-courier-mail-and-parcel-business-in-dubai-uae) |

**Assumption:** the UAE-national owner rule on the Emirates Post page may be out of date given
the 2021 foreign-ownership reforms or may be met through a free-zone setup; this is the single
biggest legal question to put to a UAE adviser.

## 3. VAT and e-invoicing

| Country | VAT                                                               | E-invoicing                                                                                                                                                                                                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KSA     | 15% (**Assumption:** standard rate as known; confirm with ZATCA). | ZATCA phase 2 (Fatoora integration) wave 25 covers VAT revenue above SAR 187,500 in any of 2022 to 2025; integrate by 1 Feb 2027 ([KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/saudi-arabia-e-invoicing-mandatory-for-taxpayers-with-revenue-above-sar-187500.html), [ZATCA](https://zatca.gov.sa/en/MediaCenter/News/Pages/Wave25-E-invoicing.aspx)). |
| UAE     | 5% (**Assumption:** standard rate as known; confirm with FTA).    | Structured XML through an Accredited Service Provider (ASP). Revenue ≥ AED 50 m: ASP by 30 Oct 2026, live 1 Jan 2027. Below AED 50 m: ASP by 31 Mar 2027, live 1 Jul 2027 ([KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-uae-phased-implementation-of-e-invoicing-beginning-january-1-2027.html)).                                                  |

Build implication: our invoice and receipt model (today Pakistani FBR-style withholding and
labels) needs a country-pluggable tax module: rate tables per country, ZATCA-compliant XML with
QR and cryptographic stamp for KSA, and an ASP connector for the UAE. Buy, do not build, the
signing and ASP parts.

## 4. Payments and COD

- Saudi e-payments: 85% of retail payments in 2025, 14.6 billion transactions
  ([SAMA](https://www.sama.gov.sa/en-us/mediacenter/news/pages/news-1139.aspx)).
- Methods to support: mada debit, Apple Pay (since 2019), STC Pay, Samsung Pay, Google Pay; BNPL
  leaders Tabby and Tamara, with Madfu emerging
  ([Checkout.com](https://www.checkout.com/blog/mastering-payments-saudi-arabia)).
- Carriers still offer COD collection (SMSA, Aramex, Naqel, iMile list it)
  ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).

Build implication: keep our COD ledger, add a payment-provider interface (card/wallet capture at
booking for the buyer, settlement to seller). **Assumption:** a regional PSP (Checkout.com,
Moyasar, HyperPay, Tap) with mada and Apple Pay covers KSA and UAE in one integration.

## 5. Data protection and hosting

| Law                                                         | Transfers abroad                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KSA PDPL (Royal Decree M/19 of 2021, amended M/148 of 2023) | Allowed for set purposes if national interests are not harmed, the destination is adequate per SDAIA, and data is minimised; otherwise Saudi SCCs, binding common rules or certification; a transfer risk assessment is required. SDAIA has not published an adequacy list; advisers suggest EU-adequate countries ([King & Spalding](https://www.kslaw.com/news-and-insights/international-personal-data-transfers-under-saudi-arabias-data-protection-law)). |
| UAE PDPL (Federal Decree-Law 45 of 2021)                    | Art. 22 adequacy with UAE Data Office approval; Art. 23 contract, express consent, contract performance and other limited cases ([US Trade.gov](https://www.trade.gov/market-intelligence/united-arab-emirates-allows-cross-border-data-flows-personal-data)). Executive regulations status must be checked with the UAE Data Office.                                                                                                                          |

Hosting facts:

- Supabase regions include Mumbai, Frankfurt, London, Paris, Zurich and others, **no Gulf
  region** ([Supabase](https://supabase.com/docs/guides/platform/regions)).
- AWS runs regions in Bahrain and the UAE
  ([AWS Bahrain](https://aws.amazon.com/blogs/aws/now-open-aws-middle-east-bahrain),
  [AWS UAE](https://aws.amazon.com/blogs/aws/now-open-aws-region-in-the-united-arab-emirates-uae)),
  so self-hosted Postgres there is possible.
- Cloudflare added Saudi Arabia as a Data Localization Suite region in 2024
  ([Intelligent CIO](https://www.intelligentcio.com/me/?p=100170)).

Pakistan is not on any adequacy list we found. **Assumption:** a separate Gulf project (new
Supabase project in Frankfurt, an EU-adequate location, with SCCs and a risk assessment) is the
cheapest lawful start; move to self-hosted Postgres in AWS Bahrain or UAE only if a regulator or
a large customer requires residency.

## 6. Addresses

- KSA: National Address is mandatory for every parcel since 1 Jan 2026
  ([Saudi Gazette](https://cdn.saudigazette.com.sa/article/657863/SAUDI-ARABIA/National-address-becomes-mandatory-for-receiving-parcel-shipments-from-Jan-1)).
  Booking must capture and validate it (building number, street, district, postal code,
  additional number, or the 8-character short address).
- Dubai: Makani gives each building a 10-digit number, searchable in Google and HERE maps
  ([u.ae](https://u.ae/en/information-and-services/transportation/smart-mobility-solutions/makani)).

Our address check (T-533, `packages/domain/src/address-check.ts`) becomes per-country: Pakistani
landmark style today, National Address for KSA, Makani or landmark for the UAE.

## 7. Arabic UI plan (reuses our Urdu RTL work)

What we already have: `dir="rtl"` layout, logical CSS properties, Urdu Nastaliq with tall line
height (T-539), the phone check that flags RTL problems (`scripts/check-mobile-layout.mjs`),
language switch and Urdu text files per screen.

Plan:

1. Add `ar` as a third locale beside `en` and `ur`; text files per screen stay the source.
2. Font: a Naskh-style Arabic face (for example Noto Naskh Arabic or IBM Plex Sans Arabic), not
   Nastaliq; line height about 1.6 instead of Urdu's 2.1, set by a `:lang(ar)` rule so Urdu is
   untouched. **Assumption:** both fonts are open-licensed; confirm before shipping.
3. Numerals: Western digits by default (prices, AWBs, phones stay left to right as today), with
   a setting for Arabic-Indic digits in display text.
4. Currency and dates per country: SAR / AED, Gregorian dates with optional Hijri display.
5. Extend the phone check with an Arabic probe and run it in CI like Urdu.

Effort **Assumption:** 2 to 3 weeks of translation and QA for the seller, buyer and track
screens; field apps (rider, hub, counter) later.

## 8. Competitors

| Company          | What is public                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SPL (Saudi Post) | Domestic economy parcel SAR 54 up to 30 kg; Express Plus SAR 141, 1 to 2 days; bundles SAR 20 to 29.95 per shipment ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).                                                                            |
| Aramex           | Domestic express SAR 85 incl. VAT up to 20 kg, next day ([Aramex](https://www.aramex.com/us/en/Ship-across-KSA-with-our-new-rates)); calculator quote SAR 110 for 1 kg Riyadh–Jeddah overnight ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)). |
| SMSA Express     | Quote only; COD collection; same-day documents in Riyadh, Jeddah, Dammam ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).                                                                                                                       |
| Naqel Express    | Quote only; 1 to 3 days domestic, 2-hour delivery in Riyadh, Jeddah, Dammam; pay on delivery ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).                                                                                                   |
| iMile            | Volume-based pricing; dedicated COD collection ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).                                                                                                                                                 |
| J&T Express      | Rate request form only ([Qoyod](https://www.qoyod.com/en/blog/online-stores/shipping-companies-in-saudi-arabia/)).                                                                                                                                                                         |
| Quiqup (UAE)     | No public price list found in this research; to be collected by quote.                                                                                                                                                                                                                     |

Store platforms in KSA (Zid, Salla) plug these carriers in directly
([Zid](https://zid.sa/en/solutions/shipping),
[Salla help](https://help.salla.sa/en/article/connect-aramex-standard-shipping/al1wqxesz2bj7goy2x58fa5x.md)),
so a new domestic carrier competes inside those integrations, not only on price.

## 9. Phased go-to-market

**Phase A, diaspora cross-border (first, about 3 months, no Gulf delivery licence):**
Gulf-based Pakistanis send gifts and goods to family in Pakistan, and buy from Pakistani sellers
on our platform for delivery in Pakistan. Payment by Gulf card or wallet through a PSP; delivery
by our existing Pakistani network. Arabic not needed (Urdu and English). Needs: PSP with mada /
Apple Pay, multi-currency prices (SAR, AED → PKR), marketing through diaspora communities. The
size signal is the remittance flow: USD 9.78 bn from KSA and USD 8.80 bn from the UAE in 2025-26
([Khaleej Times](https://www.khaleejtimes.com/business/overseas-pakistanis-send-record-416-billion-remittances-saudi-uae-lead)).
**Assumption:** the international leg (Gulf to Pakistan) for physical goods goes through a
licensed partner (Aramex, SMSA or a freight forwarder), with us doing first-mile booking and
last-mile in Pakistan.

**Phase B, partner-delivered Gulf marketplace (after Phase A traction):** Pakistani sellers list
goods for Gulf buyers; partner carriers deliver inside KSA/UAE; we handle booking, tracking,
payment and seller payouts. Needs: ZATCA/ASP e-invoicing via a provider, National Address and
Makani capture, Arabic UI for buyers, a Gulf data project (section 5).

**Phase C, own domestic delivery (only if B volume justifies):** TGA licence in KSA and Emirates
Post licence in the UAE, local entity, riders and hubs, our full stack in Arabic.

## 10. Top blockers

1. **Licensing and ownership:** TGA licence (KSA) and the Emirates Post courier licence with its
   stated UAE-national owner requirement and AED 100,000 fee (UAE).
2. **E-invoicing deadlines:** ZATCA integration by 1 Feb 2027 for in-scope taxpayers and the UAE
   ASP mandate from 2027 need a certified provider before any invoicing there.
3. **Data transfer:** no Gulf Supabase region and no adequacy route for Pakistan, so Gulf personal
   data needs a separate project in an adequate location with contracts, or Gulf self-hosting.

## 11. Next steps (for the task sheet, after founder review)

- Founder: one paid consultation each with a Saudi and a UAE licensing adviser (ownership, licence
  path, timelines, cost).
- Claude: country-pluggable tax and invoice module design; payment-provider interface; per-country
  address model; `ar` locale scaffold behind a flag.
- Both: choose Phase A PSP and cross-border partner; diaspora marketing plan.
