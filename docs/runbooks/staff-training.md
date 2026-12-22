# Staff training before the pilot (T-200)

Every person passes the hands-on check on each SOP card for their role before the pilot starts.

| Role          | Cards                                                           |
| ------------- | --------------------------------------------------------------- |
| Hub staff     | Hub: receive and dispatch; Hub: receive from bus, sort, returns |
| Hub manager   | Both hub cards + Hub manager: day close and counts              |
| Counter agent | Counter: booking and cash desk                                  |
| Rider         | Rider: pickup, delivery and cash                                |
| Finance       | Finance: bank, payouts and tax                                  |

1. Print the cards from `/staff/sop` (Urdu) or `/staff/sop?lang=en`; one card per desk.
2. Walk through the steps on the live system using test parcels (seller "Test Seller", receiver "Ahmed").
3. The person does each item in the card's "Hands-on check" while the trainer watches. No help on the second attempt.
4. The trainer (admin or hub manager, with two-step sign-in) records Passed or Not yet on `/admin/training`, with a note on anything missed. A trainer cannot sign off their own check.
5. Not yet → retrain the missed step and check again. The latest result counts.
6. Go-live gate: `/admin/training` shows everyone as ready.
