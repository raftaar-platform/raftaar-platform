# ADR 0042: Community carriers

Status: Accepted for slice 1 (T-300, 24 Dec 2026). Later slices are planned here and need their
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

## Planned (not built)

1. **KYC documents**: CNIC front/back and selfie into the private `rider-docs` pattern, verified
   by the start hub's manager before approval.
2. **Route offers**: hubs post sealed bags for a route and day; approved carriers whose route and
   days match accept one in the app. A bag moves only hub to hub.
3. **Tamper bags**: numbered seals scanned out at the origin hub and in at the destination hub; a
   broken or changed seal opens an incident and holds payment.
4. **Live location**: shared only while a bag is in hand, from origin scan to destination scan.
5. **Payment after hub scan**: earnings become payable only when the destination hub scans the
   bag in with its seal intact. This touches money rules, so it needs an update to the Product
   Specification Pack and a founder decision first.

Carriers never collect COD and never meet buyers; parcels stay in sealed bags between hubs.

## Consequences

- Admins have one more queue (`/admin/community-carriers`).
- Phone numbers stay unique across all accounts, so a rider cannot also apply with the same
  number under a second account.
