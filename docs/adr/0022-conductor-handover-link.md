# ADR 0022: Bus conductor confirms the manifest handover from a link

Date: 15 Dec 2026 · Status: accepted · Task: T-133 (FL-12)

## Context

Crates travel between cities on partner buses. The conductor is not a Raftaar user and will not
install an app or create an account, but we need proof of who took the crates and when.

## Decision

- Origin hub staff press **Conductor link** on the manifest. The database makes a random link
  token and a 6-digit code, stores only their HMAC hashes (`private.identity_hash`), and shows
  them to the staff member once. A new link can be made until the handover is confirmed.
- Staff send the **link** on WhatsApp and tell the **code in person**. The share text never
  contains the code, so a forwarded link alone cannot confirm anything.
- The link page `/m/[token]` needs no sign-in. It shows route, vehicle, crate codes and seal
  numbers only. There is no parcel, customer or COD data.
- The conductor types the code and their name (phone optional). Five wrong codes lock the link,
  and links expire after 24 hours.
- The hub desk shows "Handed over: confirmed by <name>". Locking the manifest at departure is
  not blocked on the confirmation, because a bus must not wait on a phone. A missing
  confirmation is visible to the manager.

## Consequences

- No SMS cost on the free plan. SMS or WhatsApp API delivery of the code can replace the
  in-person code after the pilot.
- The parcel state machine, money and POD rules are unchanged.
