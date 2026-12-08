# Raftaar Express system map

One page per feature: who uses it, which screens, which database functions, where the code
lives, the flow as a diagram, what happens when something goes wrong (no internet, double tap,
wrong person), the KPIs, and the tests. The founder will ask for full flow diagrams of every
feature; these pages are the source. Diagrams are [Mermaid](https://mermaid.js.org) and render on
GitHub.

**Rule for every PR that adds or changes a feature:** update its map page (or add one from
[`_template.md`](./_template.md)). `node scripts/system-map-coverage.mjs` lists database
functions from `docs/rpc-register.md` that no map page mentions yet.

## Who and how (all channels)

```mermaid
flowchart LR
  subgraph People
    C[Customer / sender]
    B[Buyer / receiver]
    S[Online seller]
    R[Rider]
    O[Outlet partner<br/>counter agent]
    H[Hub partner / staff]
    A[Admin / finance]
  end
  subgraph Channels
    W[Website raftaarexpress.pk<br/>Urdu + English, phone first]
    PWA[Rider app<br/>works offline]
    CTR[Counter screen<br/>scanner, scale, printer]
    E[Email in Urdu + English]
    WA[WhatsApp / phone<br/>0317 6468573]
  end
  subgraph Platform
    WEB[Next.js on Cloudflare]
    DB[(Supabase Postgres<br/>rules in database functions)]
    Q[Outbox + jobs<br/>every 15 s]
  end
  C --> W
  S --> W
  B --> W
  B --> E
  R --> PWA
  O --> CTR
  H --> W
  A --> W
  C -.-> WA
  W --> WEB --> DB
  PWA --> WEB
  CTR --> WEB
  DB --> Q --> E
```

## Feature index

| #   | Feature                                                                        | Who                        | Status                                             | Map                                                              |
| --- | ------------------------------------------------------------------------------ | -------------------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| 01  | Send a parcel from home (no account)                                           | Customer, counter, hub     | Live (T-122)                                       | [01-customer-send.md](./01-customer-send.md)                     |
| 02  | Rider joins and gets verified                                                  | Rider, admin / hub manager | Live (T-073, T-126)                                | [02-rider-onboarding.md](./02-rider-onboarding.md)               |
| 03  | Outlet and hub partners join                                                   | Shop / space owner, admin  | Live (T-127, T-128)                                | [03-partner-onboarding.md](./03-partner-onboarding.md)           |
| 04  | Seller sign-up and KYC                                                         | Seller, admin              | Live                                               | to write                                                         |
| 05  | Seller booking (single, bulk, labels)                                          | Seller                     | Live                                               | to write                                                         |
| 06  | Seller pickup requests                                                         | Seller, admin              | Live (rider pickup runs: T-063)                    | [06-seller-pickups.md](./06-seller-pickups.md)                   |
| 07  | Counter walk-in booking and drop-off                                           | Counter agent              | Live                                               | [07-counter.md](./07-counter.md)                                 |
| 08  | Hub receive, dispatch, delivery runs                                           | Hub staff, rider           | Live                                               | to write                                                         |
| 09  | Rider delivery, proof of delivery, offline sync                                | Rider                      | Live                                               | [09-rider-delivery.md](./09-rider-delivery.md)                   |
| 10  | Tracking and buyer link                                                        | Buyer                      | Live                                               | [10-tracking-and-buyer-link.md](./10-tracking-and-buyer-link.md) |
| 11  | COD, ledger and payouts                                                        | Finance, seller            | Live                                               | [11-cod-ledger-payouts.md](./11-cod-ledger-payouts.md)           |
| 12  | Complaints                                                                     | Seller, admin              | Live                                               | to write                                                         |
| 13  | Staff sign-in, two-step, devices                                               | Staff                      | Live                                               | to write                                                         |
| 14  | Emails, outbox and jobs                                                        | System                     | Live                                               | to write                                                         |
| 15  | Health, uptime, backups                                                        | System                     | Live                                               | to write                                                         |
| 16  | Partner settlement (commission, cash close, payouts, deposits, onboarding fee) | Outlet, hub, finance       | Steps 1 to 4 live (ADR 0016 to 0019); screens next | [16-partner-settlement.md](./16-partner-settlement.md)           |
| 17  | Marketplace, shop software, stock sync                                         | Sellers, shops             | Planned (T-304, T-402, T-403)                      | to write                                                         |

Decisions behind the rules are in [`docs/adr`](../adr); every database function is in
[`docs/rpc-register.md`](../rpc-register.md).
