# Rahim Yar Khan district: outlets per tehsil (T-301, slice 1)

Status: **proposal for founder review**, 24 Dec 2026. Docs only. Nothing here changes prices,
commission or money rules; anything that would is marked **Founder decision**.

## 1. Where we stand today

All four tehsil headquarters already have live pickup and drop-off points
(`apps/web/lib/public/public-info.ts`, shown on raftaarexpress.pk/cities):

| Tehsil         | Live points today                                                             |
| -------------- | ----------------------------------------------------------------------------- |
| Rahim Yar Khan | Main Bypass near old Khanpur Adda; Shahi Road Bypass, Chak 72                 |
| Khanpur        | Rahim Yar Khan–Khanpur Road (opposite Elementary School); Jetha Phatti; Sehja |
| Liaquatpur     | Main Liaquatpur Chowk; Kalma Chowk                                            |
| Sadiqabad      | Aslam Town (live)                                                             |

So T-301 is no longer "open the tehsils". The next step is **more depth**: cover the larger towns
outside the headquarters, and add points inside the bigger cities so most people are within a
short ride of a counter.

## 2. The district in numbers

| Tehsil         | Population (2023) | Area (km²) | Urban share | Sources  |
| -------------- | ----------------- | ---------- | ----------- | -------- |
| Rahim Yar Khan | 1,778,542         | 4,141      | 33.25%      | [1], [3] |
| Sadiqabad      | 1,381,759         | 2,548      | 23.45%      | [1], [4] |
| Liaquatpur     | 1,235,264         | 3,262      | 8.31%       | [1], [5] |
| Khanpur        | 1,169,138         | 3,190      | 27.73%      | [1], [6] |
| **District**   | **5,564,703**     |            | **24.12%**  | [1], [2] |

What this means for outlets:

- About three in four people live in rural areas [2]. Counters in towns on the main roads serve
  the surrounding villages, which travel into those towns for market days.
- Liaquatpur is the most rural tehsil (about 92% rural) [5]: few counters in town centres will
  not reach it; small-town points along the road matter more.
- Rahim Yar Khan tehsil has the largest urban population (about 591,000) [3], so it can carry
  several counters inside the city.

Transport: the N-5 runs through the district and the M-5 Multan–Sukkur motorway (392 km) has
interchanges at Zahir Pir, Rahim Yar Khan and Guddu [7]. Zahir Pir (Khanpur tehsil, 76,979
people in 2023) sits on both the N-5 and an M-5 interchange [8]. Rahim Yar Khan has an
international airport (Shaikh Zayed) [9]. The district's economy is led by sugarcane, with six
sugar mills [2].

## 3. Competitors

National couriers (TCS, Leopards, M&P, Trax, PostEx and Pakistan Post) advertise nationwide
coverage, but **branch-level presence in each tehsil is not published in a form we could cite**.
Before opening each new outlet, the area lead walks the bazaar and records, on the outlet form:
which couriers have a booking counter within 500 m, their opening hours, and the walk-in price for
a 0.5 kg parcel to Lahore. This becomes the local competitor sheet for that outlet. (Our own rate
card already follows PostEx all-in prices: docs/pricing/launch-rates.md, version 2.)

## 4. How we choose an outlet

Score each candidate shop 0–2 on each line; open only at 12 or more out of 16.

1. **Footfall**: in a main bazaar or at a chowk on the N-5 or a tehsil road; busy on market days.
2. **Sellers nearby**: home businesses and shops that already send parcels (ask the shop owner
   and two neighbours).
3. **Reach**: villages within about 10 km that have no counter of ours.
4. **Hub link**: on the daily van or bus route to our Rahim Yar Khan hub, so parcels leave the
   same day before the 12:00 cut-off used in promise dates.
5. **Shop owner**: runs a steady business already (mobile, stationery, general store, pharmacy),
   open at least 10 hours a day, 6 days a week.
6. **Space and security**: a shelf for 30–50 parcels away from the street; a lockable drawer for
   cash.
7. **Connectivity**: 4G signal for the counter app; a printer for labels and receipts (or a
   phone with Bluetooth printing).
8. **Paperwork**: CNIC and shop proof for KYC through the outlet partner application
   (/join, outlet type), the same check every partner goes through.

## 5. Candidate areas per tehsil

Areas only: shops are picked on the ground using section 4. The order inside each tehsil is the
suggested order.

| Tehsil         | Next areas (suggested)                                            | Why                                                                               |
| -------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Sadiqabad      | City centre main bazaar; second point on the N-5 side of the city | Second-largest tehsil [1]; only one live point; 324,000 urban residents [4]       |
| Khanpur        | Zahir Pir (N-5 and M-5 interchange)                               | Largest town outside the tehsil HQ that we found a census figure for (76,979) [8] |
| Rahim Yar Khan | City centre bazaar (inside the bypass); Kot Samaba on the N-5     | Largest urban population [3]; both live points are on bypasses, not in the centre |
| Liaquatpur     | Feroza and Allahabad (town centres on the tehsil roads)           | Most rural tehsil [5]; villages need a point closer than the tehsil HQ            |

Town names outside the tehsil headquarters are suggestions from local knowledge and must be
confirmed by the area lead before shop visits. We could not cite census figures for them except
Zahir Pir.

## 6. Opening an outlet: staffing and checklist

Staffing: the outlet partner and one helper are enough at the start (about 10–30 parcels a day).
Our area lead covers 4–6 outlets, visits each weekly, and is the escalation point.

Checklist (uses what is already built):

1. Partner applies online at **/join** (outlet). Admin checks KYC (/admin/kyc) and approves; this
   creates the counter node and the staff login (ADR 0015).
2. Admin adds the point to the network (/admin/network) and, once ready, to the public cities
   list so it shows on /cities and the city page.
3. Training (/admin/training): the partner books a test parcel and prints a test label
   (/counter/test-label), takes a drop-off (/counter/dropoff), issues a receipt
   (/counter/receipt) and does a counter collection with the 6-digit code (ADR 0024).
4. Cash: daily cash close and bank deposit with slip number and photo; the full amount goes to
   the company bank by the next working day (ADR 0016).
5. Hub link: the counter is added to the Rahim Yar Khan hub's daily pickup route; first week, the
   area lead checks that parcels reach the hub the same day.
6. Shop branding: outlet board, rate card poster in Urdu and English, QR to raftaarexpress.pk/track.
7. Go live: announce in the newsroom and to local sellers; add the point to the city page.

## 7. Money: what the partner earns

These are the **existing** terms (ADR 0015, ADR 0016); this plan does not change them.

- Partner earns **12% of the delivery fee (before tax)** on parcels booked at the outlet, plus
  **Rs 20 per COD parcel** handed over or collected.
- One-time onboarding fee: **Rs 25,000** outside major cities (Rs 50,000 in major cities),
  recognised over 12 months (ADR 0016).
- Commission is paid monthly by bank transfer by the 5th; cash is never netted from commission.

Worked example with today's version 2 rates (docs/pricing/launch-rates.md, before tax):

| Parcel                          | Delivery fee before tax | Partner 12% | COD handling | Partner earns |
| ------------------------------- | ----------------------- | ----------- | ------------ | ------------- |
| 0.5 kg between cities, with COD | Rs 236                  | Rs 28.32    | Rs 20        | Rs 48.32      |
| 0.5 kg within city, no COD      | Rs 135                  | Rs 16.20    | —            | Rs 16.20      |

**Founder decision (open question):** is Rahim Yar Khan a "major city" (Rs 50,000 fee) or
"other" (Rs 25,000)? This plan assumes Rs 25,000 for all four tehsils.

## 8. Break-even for a partner outlet

All inputs below are **assumptions**, not data. They need checking with the first outlets.

| Assumption                         | Value                                                                 |
| ---------------------------------- | --------------------------------------------------------------------- |
| Parcel mix                         | 70% between cities with COD, 30% within city without COD              |
| Average partner earning per parcel | 0.7 × Rs 48.32 + 0.3 × Rs 16.20 ≈ Rs 38.7                             |
| Extra monthly cost for the partner | Rs 15,000 (helper's part-time time, printer paper, electricity, data) |
| Working days per month             | 26                                                                    |

- Running break-even: Rs 15,000 ÷ Rs 38.7 ≈ **388 parcels a month**, about **15 a day**.
- Recovering the Rs 25,000 onboarding fee in 6 months adds about Rs 4,170 a month, or about
  108 parcels a month (about 4 a day): roughly **19–20 parcels a day** in total.

For the company, the same outlet brings 88% of the delivery fee to cover linehaul, the hub,
delivery and returns. Whether that covers our cost per parcel depends on the T-203 numbers once
the pilot runs; we should re-check this table with real data after 30 days.

## 9. Rollout sequence and timeline (proposal)

Assumes the founder approves this plan in the first week of January 2027 and each outlet takes
about 2 weeks from shortlist to go-live.

| Wave | When (2027)   | Outlets                                                            |
| ---- | ------------- | ------------------------------------------------------------------ |
| 1    | Weeks 1–3     | Sadiqabad city centre; Rahim Yar Khan city centre                  |
| 2    | Weeks 3–5     | Zahir Pir; Sadiqabad second point (N-5 side)                       |
| 3    | Weeks 5–8     | Kot Samaba; Feroza; Allahabad                                      |
| 4    | After 60 days | Further towns chosen from wave 1–3 data (where bookings come from) |

Gate between waves: each open outlet averages at least 15 parcels a day (the break-even above),
cash close on time on at least 95% of days, and no unresolved shortage older than 7 days.

## 10. Risks

| Risk                                     | What we do                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Low volume in rural towns                | Open in waves with the 15-a-day gate; close or merge outlets that miss it for 60 days.                  |
| Cash shortages or late deposits          | Daily close and next-day deposit (ADR 0016); shortages recovered from commission with approval.         |
| Hub link misses the same-day cut-off     | Choose outlets on the daily route (criterion 4); first-week checks by the area lead.                    |
| Partner quits after a few months         | Onboarding fee and a 12-month agreement; keep one backup shop shortlisted per area.                     |
| Competitor price cuts                    | Rate card follows PostEx all-in prices; record local prices per outlet (section 3).                     |
| Connectivity or power cuts               | The app shows an offline notice; a power bank, spare paper and a backup mobile data SIM at each outlet. |
| Seasonal swings (sugarcane harvest, Eid) | Plan staff and van capacity per season; review monthly with T-203 KPIs.                                 |

## Sources

1. City Population, Rahim Yar Khan district and tehsils, 2023 census:
   https://www.citypopulation.de/en/pakistan/punjab/admin/726__rahim_yar_khan
2. Wikipedia, Rahim Yar Khan District (urban share 2023; six sugar mills):
   https://en.wikipedia.org/wiki/Rahim_Yar_Khan_District
3. Wikipedia, Rahim Yar Khan Tehsil: https://en.wikipedia.org/wiki/Rahim_Yar_Khan_Tehsil
4. Wikipedia, Sadiqabad Tehsil: https://en.wikipedia.org/wiki/Sadiqabad_Tehsil
5. Wikipedia, Liaquatpur Tehsil: https://en.wikipedia.org/wiki/Liaquatpur_Tehsil
6. Wikipedia, Khanpur Katora Tehsil: https://en.wikipedia.org/wiki/Khanpur_Katora_Tehsil
7. Wikipedia, M-5 motorway (Pakistan): https://en.wikipedia.org/wiki/M-5_motorway_(Pakistan)
8. Wikipedia, Zahir Pir: https://en.wikipedia.org/wiki/Zahir_Pir
9. Wikipedia, Shaikh Zayed International Airport:
   https://en.wikipedia.org/wiki/Shaikh_Zayed_International_Airport

Internal: ADR 0015 (partner pay and commission), ADR 0016 (settlement and cash close), ADR 0024
(counter collection), docs/pricing/launch-rates.md (version 2 rates).
