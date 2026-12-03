# Testing like a real user (T-119)

"All tests pass" only proves what we thought of. Before calling a feature ready, ask:
**how would a real person break this?** Every money or state-changing button must survive:

| Real-user behaviour                           | What must happen                                                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Double click / double tap                     | One parcel, one payment, one event. The second press gets the first result back (`repeat: true`), never an error. |
| Slow network, answer lost, user presses again | Same as a double click: safe to retry.                                                                            |
| Signal drops mid-way on a phone               | The screen says "could not save, try again" — never a frozen button. Offline actions queue (T-062).               |
| Two staff act on the same parcel at once      | Rows are locked (`FOR UPDATE`); the second gets a clear refusal.                                                  |
| Someone else replays your request             | Refused: replays only count for the same person.                                                                  |

## Where this is covered

- `supabase/tests/real_user.test.sql` — booking, pickup request, cancel, hub dispatch to two
  riders, rider Delivered twice, rider Failed attempt twice, counter payment twice. Checks that
  money (journals, counter cash) and events are written exactly once.
- Booking keys (`book_parcel`, `book_parcels_bulk`, `counter_book`) make bookings idempotent.
- `apply_my_sync_events` (offline outbox) and `counter_dropoff` are idempotent by design.
- Buttons are disabled while a request is in flight.

## Checklist for every new feature

1. Press the main button twice quickly. Count rows afterwards.
2. Make the same call again after it succeeded (as if the answer was lost).
3. Have a second user try the same action on the same record.
4. Turn the network off mid-action on a phone.
5. Add the cases to `real_user.test.sql` (or the feature's own SQL test).
