# Personas, journeys and top tasks (T-039)

Status: draft for founder approval, 24 Dec 2026. This covers the six people who use Raftaar every
day. It is based on the screens that exist today (routes under `apps/web/app`) and on the
Pakistan pilot context: Rahim Yar Khan district and pilot corridors, Urdu first, low literacy,
cheap Android phones, patchy 3G/4G, and cash on delivery (COD).

**How tap counts were measured.** For each task we read the page and its components and counted
the taps a person needs on the happy path, from opening the app (already signed in) to seeing the
result. Typing one field counts as one tap, plus the keystrokes. Choosing from a list counts as
two taps (open, choose). "Target" is the number we want. **Met** means the build is at or under
target; **Miss** means it is over target or the task is not built.

## Design rules taken from the personas

1. Urdu first, in Nastaliq, with numbers, tracking numbers and phone numbers left to right.
2. One main action per screen, in thumb reach, at least 44 px (48 px for rider, hub and counter).
3. Spoken feedback for field staff (rider voice mode exists, T-067). Icons next to words.
4. Works offline for field staff. Nothing is lost when the signal drops (rider outbox exists).
5. Fewest fields possible. Remember what was typed before (phone, address, city).
6. Money always shown as "Rs" with the amount, and the reason. No hidden fees.

## Personas

### P1. Nasreen, home-business seller (Rahim Yar Khan)

- 34, sells hand-stitched suits from home through WhatsApp and Facebook. 20–40 parcels a week, almost
  all COD.
- Phone: mid-range Android, shared with her children. Reads Urdu well and English slowly.
- Wants: book fast between orders, know when COD money arrives, fewer returns.
- Fears: money lost, buyer refusing the parcel, typing long forms on a phone.
- Uses: `/seller`, `/seller/book`, `/seller/parcels`, `/seller/payouts`, `/seller/complaints`,
  `/seller/refer`.

### P2. Bilal, online store seller (Lahore, Shopify)

- 27, runs a Shopify store for phone accessories. 150–400 orders a week.
- Laptop at the desk, phone on the move. Comfortable in English.
- Wants: orders flow in without retyping, bulk labels, tracking pushed back to Shopify, clear
  payouts and tax certificates.
- Uses: `/seller/shopify`, `/seller/book/bulk`, `/seller/labels`, `/seller/api`,
  `/seller/payouts`, `/seller/tax-certificate`. WooCommerce plugin is planned for some peers.

### P3. Ayesha, buyer (Sadiqabad)

- 22, a student, orders clothes and cosmetics. Pays cash at the door.
- Never installs a courier app. Reacts to SMS, WhatsApp and email links.
- Wants: know when the parcel is coming, be home, a polite rider, an easy way to complain.
- Uses: `/track`, the emailed delivery code, the rating link `/r/[token]`, `/send` for her own
  home pickups.

### P4. Shahid, counter operator (outlet in a market)

- 40, runs a mobile shop that is also a Raftaar outlet. Busy counter, many walk-ins.
- Desktop or tablet with a thermal printer. Reads Urdu, some English.
- Wants: book a walk-in in under a minute, print the label and receipt, take the fee, end-of-day
  cash that matches.
- Uses: `/counter`, `/counter/receipt/[awb]`, `/counter/dropoff/[receipt]`, `/cash`.

### P5. Imran, hub staff (city hub)

- 30, shift worker at the hub. Handles hundreds of parcels per shift with a barcode scanner or the
  phone camera.
- Wants: scan in, sort to zones, hand bags to riders, load the bus with crates and seals, nothing
  missing at the count.
- Uses: `/hub`, `/hub/collect`, `/hub/count`, `/hub/crates`, `/hub/loads`, `/hub/manifests`,
  `/hub/returns`, `/hub/zones`, `/hub/incidents`.

### P6. Waqas, rider (motorbike)

- 24, delivers 30–60 parcels a day. Reads basic Urdu, little English. Low-end Android, weak signal.
- Phone in a holder, often with gloves or in the sun. Prefers voice and big buttons.
- Wants: see today's run in order, call the buyer, deliver with proof quickly, record a failed
  attempt, know his cash and earnings, get paid on time.
- Uses: `/rider` (run, pickups, wallet, rating, voice), `/rider/local`, `/rider/refer`.

Others, short: the **bus conductor** confirms crates and seals from a link (`/m/[token]`); the
**truck owner** bids on loads (`/b/[token]`); **admins and hub managers** run `/admin`.

## Journey maps

Each map lists the stage, what the person does, the screen, and the main pain point today.

### Seller (Nasreen)

| Stage       | Action                                        | Screen                     | Pain point today                                                                |
| ----------- | --------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------- |
| Discover    | Hears from another seller, opens a referral   | `/join`, `/seller/refer`   | Few Urdu examples of real savings on the join page.                             |
| Sign up     | Phone, CNIC details, bank or wallet, shop pin | `/seller/onboarding`       | Long form on a phone; fixed in T-539 for Urdu, still five sections to complete. |
| First order | Buyer name, phone, address, city, weight, COD | `/seller/book`             | Nine fields every time; no saved buyers, so repeat buyers are retyped.          |
| Hand over   | Rider pickup or drop at an outlet             | `/seller`, `/seller/local` | Pickup time window is not shown on the overview card.                           |
| Track       | Watches parcels, edits address if needed      | `/seller/parcels`          | Status words are clear; no filter for "needs my action".                        |
| Get paid    | Sees COD collected and payout dates           | `/seller/payouts`          | Clear, but no push when money is paid out; she has to check.                    |
| Problems    | Raises a complaint or a return                | `/seller/complaints`       | Works; the response time is not promised on screen.                             |
| Grow        | Refers other sellers, earns credit            | `/seller/refer`            | Rewards and levels (T-075) not built yet.                                       |

### Seller (Bilal, Shopify)

| Stage     | Action                          | Screen                                       | Pain point today                                               |
| --------- | ------------------------------- | -------------------------------------------- | -------------------------------------------------------------- |
| Connect   | Installs and connects the store | `/seller/shopify`                            | Works through the Dev Dashboard app; not on the App Store yet. |
| Book      | Books open orders one by one    | `/seller/shopify`                            | One tap per order; no "book all selected".                     |
| Labels    | Prints labels in bulk           | `/seller/labels`                             | Good: one page, A6 thermal.                                    |
| Sync      | Tracking goes back to Shopify   | automatic (`fulfillmentCreate`)              | Not yet tried on a live store.                                 |
| Reconcile | Payouts and tax certificates    | `/seller/payouts`, `/seller/tax-certificate` | CSV export for accounting not offered.                         |

### Buyer (Ayesha)

| Stage    | Action                                       | Screen / channel  | Pain point today                                                  |
| -------- | -------------------------------------------- | ----------------- | ----------------------------------------------------------------- |
| Ordered  | Gets a "parcel booked" message with tracking | email, `/track`   | Email only for many buyers; SMS/WhatsApp (T-005) not live yet.    |
| Waiting  | Checks where the parcel is                   | `/track`          | Clear timeline; no expected delivery time window.                 |
| Delivery | Gives the 6-digit code, pays cash            | rider at the door | Buyers without email cannot get a code; hub call is the fallback. |
| After    | Rates the delivery                           | `/r/[token]`      | One tap on stars plus optional comment: good.                     |
| Problem  | Wants to report a problem                    | `/contact`        | No buyer complaint form tied to the tracking number.              |

### Counter operator (Shahid)

| Stage       | Action                                          | Screen                       | Pain point today                                                                               |
| ----------- | ----------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Walk-in     | Sender and buyer details, weight, city, payment | `/counter`                   | Up to 11 fields (sender, buyer, address, city, weight, declared, method, provider, reference). |
| Fee         | Takes cash or wallet payment                    | `/counter` (fee step)        | Fee shown clearly before saving: good.                                                         |
| Print       | Label and receipt on 100 × 150 mm               | `/counter/receipt/[awb]`     | Good. Opens a print view; one more tap to print.                                               |
| Seller drop | Receives a seller's parcels with a drop receipt | `/counter/dropoff/[receipt]` | Works; no scan-to-receive on the counter yet.                                                  |
| Day end     | Hands cash to the hub, report                   | `/cash`, `/cash/report`      | Works; no reminder before the cut-off time.                                                    |

### Hub staff (Imran)

| Stage     | Action                                | Screen                          | Pain point today                                                     |
| --------- | ------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| Inbound   | Scans parcels in (scanner or camera)  | `/hub`                          | Fast with a scanner; camera scan works on phones.                    |
| Sort      | Parcels to zones                      | `/hub/zones`                    | Zones are set up by a manager; sorting screen shows zone per parcel. |
| Rider out | Hands ready parcels to a rider        | `/hub`                          | Works; call-confirm radio is a small target on phones.               |
| Linehaul  | Crates, seals, manifest, bus handover | `/hub/crates`, `/hub/manifests` | Several screens in a row; no single "load the bus" flow.             |
| Count     | Shift count and variances             | `/hub/count`                    | Works; differences are listed, but no photo for damage.              |
| Returns   | Returns back to seller                | `/hub/returns`                  | Works.                                                               |
| Incidents | Logs damage, loss or delay            | `/hub/incidents`                | Works; no photo upload.                                              |

### Rider (Waqas)

| Stage     | Action                                          | Screen                   | Pain point today                                          |
| --------- | ----------------------------------------------- | ------------------------ | --------------------------------------------------------- |
| Start day | Collects bag at the hub, sees the run           | `/rider`                 | Run list shows attempt count and COD; no map order yet.   |
| Pickups   | Picks up from sellers                           | `/rider` (pickups)       | Works; seller location from shop pin.                     |
| Call      | Calls the buyer                                 | `/rider` (`tel:` link)   | One tap: good. No WhatsApp button.                        |
| Deliver   | Photo, 6-digit code (or hub call), collect cash | `/rider` (deliver)       | Works offline with the outbox; voice reads results aloud. |
| Failed    | Records the reason and a retry date             | `/rider` (failed)        | Works offline.                                            |
| Cash      | Hands COD to the hub, sees wallet               | `/rider` (wallet)        | Works.                                                    |
| Earn      | Sees rating, refers riders                      | `/rider`, `/rider/refer` | Bonuses and levels (T-075) not built yet.                 |

## Top 10 tasks per role, with targets

### Seller

| #   | Task                                | Target taps / time | Today (counted)                           | Result |
| --- | ----------------------------------- | ------------------ | ----------------------------------------- | ------ |
| 1   | Book one COD parcel                 | 8 / 45 s           | 1 open + 9 fields + 1 submit = 11 / ~70 s | Miss   |
| 2   | Book a parcel for a repeat buyer    | 4 / 15 s           | Same as new (11); no saved buyers         | Miss   |
| 3   | Print today's labels                | 3 / 10 s           | Overview → Labels → Print = 3             | Met    |
| 4   | Find a parcel by tracking or phone  | 3 / 10 s           | Parcels → search → result = 3             | Met    |
| 5   | See COD money due and next payout   | 2 / 5 s            | Overview card → Payouts = 2               | Met    |
| 6   | Fix a buyer's address before pickup | 4 / 20 s           | Parcels → parcel → edit → save = 4        | Met    |
| 7   | Raise a complaint                   | 5 / 60 s           | Complaints → form (3 fields) → send = 5   | Met    |
| 8   | Book 50 orders from a file          | 4 / 60 s           | Book → Bulk → upload → confirm = 4        | Met    |
| 9   | Book a Shopify order                | 2 / 5 s per order  | Shopify → Book = 2 per order              | Met    |
| 10  | Refer another seller                | 2 / 5 s            | Refer → copy or share link = 2            | Met    |

### Buyer

| #   | Task                            | Target    | Today                                      | Result |
| --- | ------------------------------- | --------- | ------------------------------------------ | ------ |
| 1   | Track a parcel from the message | 1 / 3 s   | Link opens `/track` with the number = 1    | Met    |
| 2   | Track without the link          | 3 / 15 s  | `/track` → type number → Track = 3         | Met    |
| 3   | Know the delivery day           | 1 / 3 s   | Timeline shows status; no expected window  | Miss   |
| 4   | Get the delivery code           | 0         | Email only; no SMS/WhatsApp yet            | Miss   |
| 5   | Rate the delivery               | 2 / 5 s   | Link → stars (+ optional comment) = 2      | Met    |
| 6   | Reschedule the delivery         | 3 / 15 s  | Only by telling the rider; no self-service | Miss   |
| 7   | Report a problem on a parcel    | 4 / 30 s  | Contact page, not tied to the parcel       | Miss   |
| 8   | Book a home pickup              | 10 / 90 s | `/send`: email code + form ≈ 12            | Miss   |
| 9   | See past home pickups           | 2 / 5 s   | `/send/bookings` = 2                       | Met    |
| 10  | Use referral credit             | 0 extra   | Applied automatically, up to Rs 50         | Met    |

### Counter operator

| #   | Task                         | Target    | Today                                          | Result |
| --- | ---------------------------- | --------- | ---------------------------------------------- | ------ |
| 1   | Book a walk-in, cash fee     | 10 / 60 s | Up to 11 fields + method + submit ≈ 13 / ~90 s | Miss   |
| 2   | Print label and receipt      | 2 / 5 s   | Receipt page → Print = 2                       | Met    |
| 3   | Take a wallet payment        | 3 extra   | Method + provider + reference = 4 extra        | Miss   |
| 4   | Receive a seller's drop-off  | 3 / 15 s  | Drop receipt page, per parcel                  | Met    |
| 5   | Find a parcel for a customer | 3 / 10 s  | `/track` from the counter = 3                  | Met    |
| 6   | Print a test label           | 2         | `/counter/test-label` = 2                      | Met    |
| 7   | See today's takings          | 2 / 5 s   | `/cash` = 2                                    | Met    |
| 8   | Hand cash to the hub         | 4 / 30 s  | `/cash` → hand over → confirm = 3–4            | Met    |
| 9   | Re-print a lost label        | 3         | Receipt page by AWB = 3                        | Met    |
| 10  | Book for a repeat sender     | 5 / 20 s  | No saved senders; same as new                  | Miss   |

### Hub staff

| #   | Task                                 | Target        | Today                                          | Result |
| --- | ------------------------------------ | ------------- | ---------------------------------------------- | ------ |
| 1   | Receive 20 parcels                   | 20 scans + 1  | Scan each into the box + Receive = 21          | Met    |
| 2   | Hand parcels to a rider              | scans + 2     | Rider select + scans + confirm                 | Met    |
| 3   | Confirm a buyer by phone             | 2             | Radio yes/no + save = 2 (small radios)         | Met    |
| 4   | Make a crate and seal it             | scans + 3     | `/hub/crates`                                  | Met    |
| 5   | Load a bus (manifest)                | 1 flow        | Crates → Manifests → handover link (3 screens) | Miss   |
| 6   | Shift count                          | scans + 1     | `/hub/count`                                   | Met    |
| 7   | Log damage with a photo              | 4 incl. photo | `/hub/incidents` has no photo                  | Miss   |
| 8   | Process a return                     | scan + 2      | `/hub/returns`                                 | Met    |
| 9   | Collect seller pickups (hub collect) | 3             | `/hub/collect`                                 | Met    |
| 10  | See what is waiting / late           | 1             | Hub board on `/hub`                            | Met    |

### Rider

| #   | Task                                     | Target   | Today                                                   | Result |
| --- | ---------------------------------------- | -------- | ------------------------------------------------------- | ------ |
| 1   | See today's run                          | 1 / 2 s  | Open `/rider` = 1                                       | Met    |
| 2   | Call the buyer                           | 1        | `tel:` button = 1                                       | Met    |
| 3   | Deliver a COD parcel with code and photo | 6 / 30 s | Deliver → photo (2) → code (1 + 6 digits) → confirm = 5 | Met    |
| 4   | Deliver when the buyer has no email      | 6 / 60 s | Hub call method, wait for the hub = 4 + waiting         | Met    |
| 5   | Record a failed attempt                  | 3 / 10 s | Failed → reason (2) → save = 4                          | Miss   |
| 6   | Reschedule for a date the buyer gave     | 4 / 15 s | Failed → reason → date → save = 5                       | Miss   |
| 7   | Work with no signal                      | 0 extra  | Outbox keeps photo, GPS and code; syncs later           | Met    |
| 8   | Hear what happened (voice)               | 0 extra  | Voice toggle reads results aloud                        | Met    |
| 9   | Check cash to hand in and earnings       | 1 / 3 s  | Wallet on `/rider` = 1 scroll                           | Met    |
| 10  | WhatsApp the buyer ("I am outside")      | 1        | Not built                                               | Miss   |

## Ranked fixes

Ranked by how many people they help multiplied by how often, divided by effort. Each fix names the
role, the task it moves to "Met", and a suggested task ID.

| Rank | Fix                                                                                                                                        | Helps           | Effort          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | --------------- |
| 1    | **Saved buyers and senders**: type the phone, and name, address and city fill in from the last parcel. Seller tasks 1–2, counter 1 and 10. | Seller, counter | M               |
| 2    | **SMS / WhatsApp delivery code and status messages** once T-005 is done, so buyers without email get the code and updates.                 | Buyer, rider    | M (needs T-005) |
| 3    | **Expected delivery window and self-reschedule on `/track`** (pick a day; rider sees it).                                                  | Buyer, rider    | M               |
| 4    | **One-tap failed reasons** (big buttons instead of a dropdown; "rescheduled" opens the date picker).                                       | Rider           | S               |
| 5    | **WhatsApp button next to Call** on the rider run, with a prefilled Urdu message.                                                          | Rider, buyer    | S               |
| 6    | **Report a problem on the parcel page** (`/track` → "Problem with this parcel"), routed into complaints.                                   | Buyer, seller   | S               |
| 7    | **Shorter seller booking**: weight and declared value default from the last parcel; city from the address check (T-533).                   | Seller          | S               |
| 8    | **Counter wallet payment in one step**: provider buttons and a reference field only when needed.                                           | Counter         | S               |
| 9    | **"Load the bus" single flow**: crates → seal → manifest → conductor link on one screen.                                                   | Hub             | M               |
| 10   | **Photo on hub incidents and counts.**                                                                                                     | Hub, finance    | S               |
| 11   | **Shopify "book all selected"** and payouts CSV export.                                                                                    | Online seller   | S               |
| 12   | **Payout push message** when COD money is sent.                                                                                            | Seller          | S (needs T-005) |

## Next steps

1. Founder reviews the personas and the ranked fixes; marks which to build first.
2. Each approved fix becomes a task in the task sheet under its phase and epic.
3. T-041: test the top tasks with five real users per role in Urdu and update the "Today" columns.
