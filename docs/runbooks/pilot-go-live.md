# Pilot go-live on two corridors (T-202)

Use `/admin/go-live`. Do not start until every gate item is green and the founder has confirmed T-009.

## Gate

- Two corridors active, each with an active carrier contract (`/admin/carriers`).
- Active rate card (`/admin/pricing`).
- Two finance users, so payouts and payments have a second approver.
- At least two active riders.
- Every staff member passed their SOP checks (`/admin/training`).
- At least 10 pilot sellers booking live (`/admin/pilot`).
- No open system alerts (`/admin/health`).
- Founder: paid hosting and database plans, and a backup restore tested (`restore-backup.md`).

## Day 1

1. Morning: hub managers confirm crates, seals and scanners; riders open their runs.
2. Sellers book in the portal (single or bulk CSV). Any seller who sends an order on WhatsApp instead: the counter agent books it in the portal straight away and replies with the tracking number.
3. Origin hub: crate, seal, manifest, bilty, hand over to the bus.
4. Destination hub: receive with seal check, sort, dispatch riders.
5. Evening: cash day close and blind count at both hubs.

## Week 1 WhatsApp parallel run

- Each seller keeps their usual WhatsApp group with us for the first 7 days.
- At closing, send each seller their day's numbers from the "Week 1" section (one tap per seller).
- If a seller's own list does not match, log an incident on `/hub/incidents` and fix it the same day.
- After 7 days with no unresolved mismatches, stop the daily WhatsApp numbers; the portal and email updates continue.

## Done when

`/admin/go-live` shows two corridors with parcels delivered end to end.

## Stop rule

Pause new bookings (keep delivering what is already booked) if a seal is broken with parcels missing, cash at a hub does not balance for two days in a row, or an open critical alert lasts more than 2 hours. Follow `incident-response.md`.
