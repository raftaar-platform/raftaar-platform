# ADR 0042: Community carriers

Status: Accepted for slices 1 and 2 (T-300, 24 Dec 2026). Later slices are planned here and need their
own review before they are built.

## Context

Many people already travel between our cities on fixed days (students, traders, bus and van
regulars). T-300 lets them carry sealed Raftaar parcels on that trip and earn per parcel, adding
cheap capacity between hubs without a contract. The database already has the
`community_carrier` role and rider kind (identity migration, 29 Nov). The word "carrier" alone
means bus and van operators under contract (`carrier_contracts`, `/admin/carriers`), so this
feature is always called **community carrier** in code and screens.

## Decision (slice 1, built)

- `/apply/carrier` (Urdu first, English): email code sign-in, then name, mobile, start city, end
  city, usual travel days (ISO weekdays) and travel mode. Only the **last 4 CNIC digits** are
  stored, as rider KYC does; the CNIC itself is checked in person at the hub. Linked from `/join`.
- `community_carrier_applications`: one row per person; row security on with no policy, so it is
  reached only through four functions: `apply_as_community_carrier` (also re-apply after a
  rejection), `my_community_carrier_application`, `community_carrier_review_queue` and
  `review_community_carrier` (admins only, never their own, a reason of 5+ characters to reject).
- Approval grants the `community_carrier` role at the hub of the start city
  (`private.delivery_node_for_city`). The start city must have a hub (`AREA_NOT_SERVED`).
- Single admin review, the same as rider applications (T-126); no two-person rule because no
  money moves at this step.
- No change to the parcel state machine, money handling or proof-of-delivery rules.

## Decision (slice 2, built): route offers and tamper bags, no payout

- `carrier_route_offers` + `carrier_offer_bags` (row security on, no policy; functions only). A hub's
  staff post an offer at `/hub/route-offers`: destination hub, travel date (today to 14 days
  ahead), max weight (up to 25 kg) and 1-10 sealed tamper bags. Bag numbers are unique forever,
  so a seal can never be reused.
- Approved carriers (approved application + active `community_carrier` role) see open offers on
  their route in either direction at `/carrier` (Urdu first), with a note when the date is not one
  of their usual days. First come wins (`accept_route_offer` locks the row); at most 2 active trips
  per carrier.
- Origin handover (`record_route_offer_handover`) needs every bag scanned; if one is missing or
  extra, nothing is handed over and the hub sees which. Destination receipt
  (`record_route_offer_receipt`) records what arrived; a missing bag opens a `LOST` incident
  (severity 3), an unexpected one an `OTHER` incident, at the destination hub.
- Parcels inside the bags do **not** change status, and no money moves: the parcel state machine,
  money handling and proof-of-delivery rules are untouched. Slice 2 runs as trial trips.

## Planned (not built)

0. **Parcels on the trip**: link bags to sealed crates so handover moves their parcels
   `IN_TRANSIT` and receipt moves them `DEST_HUB` (the same transitions a bus manifest makes). This
   uses the existing state machine but needs a founder decision on custody before it is built.

1. **KYC documents**: CNIC front/back and selfie into the private `rider-docs` pattern, verified
   by the start hub's manager before approval.
2. **Route offers**: built in slice 2.
3. **Tamper bags**: bag numbers and scans built in slice 2; holding payment on a broken seal comes
   with item 5.
4. **Live location**: shared only while a bag is in hand, from origin scan to destination scan.
5. **Payment after hub scan**: earnings become payable only when the destination hub scans the
   bag in with its seal intact. This touches money rules, so it needs an update to the Product
   Specification Pack and a founder decision first.

Carriers never collect COD and never meet buyers; parcels stay in sealed bags between hubs.

## Consequences

- Admins have one more queue (`/admin/community-carriers`).
- Phone numbers stay unique across all accounts, so a rider cannot also apply with the same
  number under a second account.
