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
