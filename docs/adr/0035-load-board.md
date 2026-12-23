# ADR 0035: Truck and van load board

Status: Accepted (founder decisions 23-24 Dec 2026)

## Context

Truck and van owners returning empty can carry our sealed crates hub to hub (FL-31). Research in
`docs/research/t306-load-board.md`. Founder decisions: all active corridors; Raftaar loads only;
pay through any bank channel or wallet with maker-checker; withholding tax on all carrier
payments.

## Decision

- **Who can bid**: a transport operator with an approved, ACTIVE `PER_TRIP` carrier contract
  (ADR 0031, two-person approval) valid today, for the route or for all routes. Verification is
  the contract; no separate KYC table in this release.
- **Access**: each operator gets a personal link `/b/<token>` from `/admin/load-board`. Only a
  hash is stored (`private.identity_hash('board_link', …)`); reissuing closes the old link;
  admins can close it. The page shows route, crates, times and the highest fare — never parcel,
  customer or COD data.
- **Posting**: origin hub staff post a DRAFT manifest with no carrier as a load: highest fare,
  bid deadline (before pick-up), pick-up after, deliver by (`/hub/loads`).
- **Bids**: one per carrier per load, changeable until the deadline; fare within the highest
  fare; arrival between pick-up and deliver-by.
- **Award**: origin hub staff award; lowest fare wins, ties to the earlier arrival, then the
  earlier bid (`packages/domain` `pickWinner`). A unique index allows one ACCEPTED bid per load.
  The award calls `set_manifest_carrier`, so the manifest carries the winner's contract and the
  bid as trip fare; payment then follows ADR 0034 unchanged (booked on ARRIVED).
- **No-show**: staff mark it while the manifest is still DRAFT; the manifest is freed, the load
  reopens for up to 2 hours, and two no-shows suspend the carrier from bidding for 30 days.
- No change to the parcel state machine, money handling or proof of delivery.

## Open

- Withholding tax rate and section for carriers (tax adviser, ADR 0034).
- Tamper bags and live location are T-300 (community carrier).
