# T-306 research: truck and van load board (draft for founder review)

Status: research only. Building starts after T-300 and the pilot gate (T-205).

## 1. What we want

Owners of trucks and vans that return empty after a trip see Raftaar Express loads on our
corridors, bid (tons or crates, price), get accepted, unload at our hub, and are paid through
carrier payables (T-155). Done when: two bids on one load give one accepted carrier, the unload
scan at the hub closes the trip, and payment goes through carrier payables.

## 2. The market and what it teaches

| Player                                           | What they did                                                                                                                                                                                              | Lesson for us                                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BridgeLinx (Lahore, 2020)                        | Digital freight marketplace for large shippers (cement, textile, exporters); raised a $10m seed in 2021, reported 15,000+ trucks and bidding between truckers, plus some own trucks to keep service steady | Bidding lowers fares, but large shippers want guaranteed capacity: keep our own contracted buses/trucks (T-155) as the base, use the board only for extra loads and backhauls |
| Truck It In (Karachi, 2020)                      | Trucking platform for SMEs; raised $17.5m by early 2022, then cut about 30% of staff in mid-2022 to "recalibrate"                                                                                          | Growth paid for with subsidies does not last; the board must be profitable per load from day one and run on our existing ops team                                             |
| Freightix and regional players (TruKKer, Lorryz) | Freight networks with tracking, rate information and bids                                                                                                                                                  | Standard features are expected: posted rate guide, live status, documents, fast payment                                                                                       |

Market size quoted by these companies ranges from $25bn to $35bn a year for Pakistani road
freight; we only need a tiny slice: our own parcel volume between hubs.

## 3. Our angle (why it can work for us)

- Not a general freight exchange. Loads are only our sealed crates between our hubs, so cargo
  type, packing and hand-over are standard and the risk is known.
- Return trips: a truck that brought goods to Islamabad and goes back to Multan empty is cheaper
  than a new booking. Owners earn on a trip they make anyway.
- Fast pay is the hook: trucks paid within 24–48 hours of the unload scan (already the rule in
  ADR 0034), through the same maker-checker payments.

## 4. Proposed design (for T-306)

1. Load posted from the manifest screen: corridor, crates, weight, earliest pickup, latest
   arrival, ceiling price (from the carrier rate card).
2. Verified carriers only: CNIC, vehicle registration, route permit; same KYC pattern as riders.
3. Sealed bids until a deadline (or first bid at or under a "take now" price). One bid per carrier.
4. Award rule: lowest price that meets the arrival time, tie to the carrier with the better
   on-time record. A second award on the same load is impossible (database constraint).
5. Hand-over uses the existing manifest, seal and bilty flow; the unload scan at the destination
   hub closes the trip and books the carrier payable line.
6. No-show or late: score drops; two no-shows suspend bidding for 30 days.
7. KPIs: cost per crate-km versus contracted buses, on-time arrival, bids per load, payment time.

## 5. Founder decisions (23 Dec 2026)

- Payment: through every banking channel and mobile wallet (bank transfer, JazzCash, Easypaisa
  and others), still with maker-checker approval.
- Owners carry only Raftaar Express loads on the board, never their own separate goods.
- Withholding tax applies to all carrier payments (rates and section to be confirmed with the tax
  adviser before go-live, ADR 0034).

- Corridors (24 Dec 2026): the board opens on all active corridors at once.

Built in T-306 (ADR 0035): `/hub/loads`, `/b/<link>` for carriers, `/admin/load-board`.

## Sources

- TechCrunch, BridgeLinx $10m seed (Sep 2021): https://techcrunch.com/2021/09/13/digital-freight-marketplace-bridgelinx-raises-10-million-in-pakistans-largest-seed-funding/
- Business Recorder, BridgeLinx supplement (Mar 2022): https://www.brecorder.com/news/40158484
- Dawn, Truck It In $13m seed (Feb 2022): https://www.dawn.com/news/1673263
- ProPakistani, Truck It In layoffs (Jun 2022): https://propakistani.pk/2022/06/01/truck-it-in-joins-airlift-and-swvl-and-fires-around-30-employees/
- Dawn, freight marketplace startups and $35bn trucking market (Mar 2023): https://www.dawn.com/news/1741009
