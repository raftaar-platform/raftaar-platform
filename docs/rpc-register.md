# RPC register

Every `SECURITY DEFINER` function callable by signed-in users is listed here with the
check it performs. The Supabase advisor flags these by design (lint 0029); a function
missing from this table is a review blocker.

| Function                                                     | Who may call                                             | Checks inside the function                                                                                                | Task  |
| ------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----- |
| `accept_pickup_job(request)`                                 | Rider                                                    | Caller has a live PENDING offer; one conditional UPDATE so only the first accept wins                                     | T-072 |
| `counter_pickup_job(request, price)`                         | Rider                                                    | Live offer; customer-offer mode only; price within floor/cap; one counter per rider                                       | T-072 |
| `accept_counter_offer(offer)`                                | Requester                                                | Caller owns the request; offer is COUNTERED and not expired; request still SEARCHING                                      | T-072 |
| `rider_heartbeat(online, lat, lng, accuracy)`                | Rider                                                    | Caller is an active rider; writes only their own row                                                                      | T-072 |
| `record_cash_deposit(rider, node, amount)`                   | Hub staff, hub manager, counter agent                    | Caller holds a role at that node; amount ≤ cash the rider holds                                                           | T-022 |
| `approve_payout(payout)`                                     | Finance, super admin                                     | Role check; payout must be DRAFT                                                                                          | T-022 |
| `mark_payout_paid(payout, txn, slip, last4)`                 | Finance, super admin                                     | Role check; payout APPROVED; caller is not the approver (maker-checker); slip, transaction ID and source account required | T-022 |
| `create_crate(origin, destination)`                          | Hub staff, hub manager                                   | Caller works at the origin node                                                                                           | T-023 |
| `add_parcel_to_crate(crate, awb)`                            | Hub staff, hub manager                                   | Origin staff; parcel IN_HUB at that node; not already in an unreceived crate; crate still OPEN                            | T-023 |
| `seal_crate(crate, seal)`                                    | Hub staff, hub manager                                   | Origin staff; crate OPEN and not empty                                                                                    | T-023 |
| `create_manifest(corridor, vehicle, driver, phone)`          | Hub staff, hub manager                                   | Origin staff of an active corridor                                                                                        | T-023 |
| `add_crate_to_manifest(manifest, crate)`                     | Hub staff, hub manager                                   | Origin staff; crate SEALED and on the same corridor; manifest still DRAFT                                                 | T-023 |
| `lock_manifest(manifest)`                                    | Hub staff, hub manager                                   | Origin staff; manifest DRAFT and not empty; moves parcels to IN_TRANSIT                                                   | T-023 |
| `receive_crate(crate, seal, scanned_awbs)`                   | Hub staff, hub manager                                   | Destination staff; crate IN_TRANSIT; records seal mismatch, missing and extra parcels                                     | T-023 |
| `open_dispute(parcel, category, description)`                | Seller of the parcel, staff at its nodes, admin, finance | Caller is a party to the parcel; one open dispute per parcel; holds any payout containing it (BR-09)                      | T-024 |
| `add_dispute_note(dispute, note, evidence)`                  | Same parties                                             | Dispute still open; notes are append-only                                                                                 | T-024 |
| `resolve_dispute(dispute, outcome, note)`                    | Admin, finance                                           | Role check; dispute open; writes the audit log; releases the payout hold                                                  | T-024 |
| `report_incident(kind, severity, description, node, parcel)` | Active rider, hub staff at the node, admin               | Role check                                                                                                                | T-024 |
| `submit_offline_events(device, events)`                      | Any signed-in user (rider app)                           | Max 500 per batch; stored once per client event id; content immutable afterwards                                          | T-024 |

Helpers in the `private` schema are not exposed through the API.
