# RPC register

Every `SECURITY DEFINER` function callable by signed-in users is listed here with the
check it performs. The Supabase advisor flags these by design (lint 0029); a function
missing from this table is a review blocker.

| Function                                      | Who may call                          | Checks inside the function                                                                                                | Task  |
| --------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----- |
| `accept_pickup_job(request)`                  | Rider                                 | Caller has a live PENDING offer; one conditional UPDATE so only the first accept wins                                     | T-072 |
| `counter_pickup_job(request, price)`          | Rider                                 | Live offer; customer-offer mode only; price within floor/cap; one counter per rider                                       | T-072 |
| `accept_counter_offer(offer)`                 | Requester                             | Caller owns the request; offer is COUNTERED and not expired; request still SEARCHING                                      | T-072 |
| `rider_heartbeat(online, lat, lng, accuracy)` | Rider                                 | Caller is an active rider; writes only their own row                                                                      | T-072 |
| `record_cash_deposit(rider, node, amount)`    | Hub staff, hub manager, counter agent | Caller holds a role at that node; amount ≤ cash the rider holds                                                           | T-022 |
| `approve_payout(payout)`                      | Finance, super admin                  | Role check; payout must be DRAFT                                                                                          | T-022 |
| `mark_payout_paid(payout, txn, slip, last4)`  | Finance, super admin                  | Role check; payout APPROVED; caller is not the approver (maker-checker); slip, transaction ID and source account required | T-022 |

Helpers in the `private` schema are not exposed through the API.
