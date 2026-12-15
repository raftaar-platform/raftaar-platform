# 18 Long-distance: crates and manifests (bus network)

- **Tasks / PRs:** linehaul foundation (database only)
- **Who:** Hub staff at the sending and receiving city
- **Status:** Database ready; screens come with inter-city service (Phase 2)

## What it does

Parcels going to another city are put into a crate, the crate is sealed, crates are listed on a
manifest for a bus, the manifest is locked, and the receiving hub checks each crate's seal and
contents. Any mismatch is recorded as an exception.

## Database

| Function                                                    | Migration                     | Notes                                        |
| ----------------------------------------------------------- | ----------------------------- | -------------------------------------------- |
| `create_crate`, `add_parcel_to_crate`, `seal_crate`         | `20261129165457_linehaul.sql` | Crate OPEN → SEALED                          |
| `create_manifest`, `add_crate_to_manifest`, `lock_manifest` | same                          | Manifest DRAFT → locked, crates IN_TRANSIT   |
| `receive_crate`                                             | same                          | Checks seal; SEAL_MISMATCH / MISSING / EXTRA |

## Flow

```mermaid
flowchart LR
  A[Parcels for city B] --> B[create_crate]
  B --> C[add_parcel_to_crate]
  C --> D[seal_crate<br/>seal number]
  D --> E[create_manifest<br/>bus, route]
  E --> F[add_crate_to_manifest]
  F --> G[lock_manifest<br/>crates in transit]
  G --> H[Bus to city B]
  H --> I[receive_crate<br/>check seal + contents]
  I -- all match --> J[Parcels IN_HUB at city B]
  I -- mismatch --> K[Exception recorded:<br/>seal / missing / extra]
```

## Conductor handover (T-133, ADR 0022)

```mermaid
flowchart LR
  A[Hub staff: Conductor link] -->|issue_manifest_handover| B[Link + 6-digit code]
  B -->|link on WhatsApp| C[Conductor opens /m/token]
  B -->|code told in person| C
  C -->|partner_manifest_view| D[Crates and seals shown]
  D -->|partner_confirm_handover| E{Code right?}
  E -->|yes| F[Handover confirmed, shown on hub desk]
  E -->|no, 5 times| G[Link locked, staff issue a new one]
```

| Function                   | Who              | What                                                    |
| -------------------------- | ---------------- | ------------------------------------------------------- |
| `issue_manifest_handover`  | Origin hub staff | New link and code (24 h); refused once confirmed        |
| `partner_manifest_view`    | Anyone with link | Route, vehicle, crate codes and seals; nothing personal |
| `partner_confirm_handover` | Anyone with link | Code + name; 5 wrong codes lock the link                |

Screens: `/hub/manifests` (Conductor link button), `/m/[token]` (conductor page). Tests: `supabase/tests/manifest_handover.test.sql`.

## Incidents and bus operator score (T-134)

Seal mismatches and missing or extra parcels found by `receive_crate` are listed at `/hub/incidents`. The hub manager closes each with a note (`resolve_linehaul_exception`). The same page shows each bus operator's last 30 days from `linehaul_operator_counts`, scored by `operatorScore` in `packages/domain` (seal problems 40, missing parcels 40, late arrivals 20 with a 2-hour grace; "new" under 3 trips). Tests: `supabase/tests/linehaul_incidents.test.sql`, `packages/domain/test/operator-score.test.ts`.

## When things go wrong

| Situation      | What happens                                  |
| -------------- | --------------------------------------------- |
| Seal broken    | SEAL_MISMATCH exception, manager investigates |
| Parcel missing | MISSING_PARCEL exception                      |
| Double scan    | Crate already sealed / received: refused      |

## KPIs

Crates per route per day; seal mismatch rate; time on the road.

## Tests

`supabase/tests/linehaul.test.sql`.
