# T-074 research: referral programme (draft for founder review)

Status: **amounts and rules approved by the founder (24 Dec 2026)**. Build (T-074) follows the
code tidy (T-500 series) and the design system, per the founder's agreed order.

## 1. What we want

Customers, sellers and riders bring in more of the same. Each person gets a code and a link.
Rewards are released **only at a milestone** (real delivered business), never at sign-up.
Self-referrals and referral rings are blocked; amounts are editable in admin (task sheet FL-35).

## 2. What others in Pakistan pay

| Programme                 | What is public                                                                                                      | What it tells us                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Daraz Dosti (customers)   | Rs 100 in the Daraz wallet per app install from your link; at most Rs 1,000 per person; paid after two working days | Small fixed reward, hard cap, short hold              |
| Careem (captains, 2017)   | Rs 2,000 to the referrer and Rs 500 to the new captain                                                              | Supply-side referrals pay far more than customer ones |
| Careem bonuses (captains) | Trip-count bonuses in Karachi, Lahore, Islamabad                                                                    | Riders respond to milestone bonuses                   |

Couriers (Leopards, TCS, PostEx, Trax) publish no seller referral programme that we could find;
they compete on seller discounts and payout speed instead. A referral programme is therefore a
way to stand out, not table stakes.

## 3. Proposed rewards (for the founder to set; all editable in admin)

| Who refers whom     | Milestone (all within 60 days)                                            | Referrer gets               | New person gets                        | Cap                |
| ------------------- | ------------------------------------------------------------------------- | --------------------------- | -------------------------------------- | ------------------ |
| Customer → customer | First parcel **delivered and paid** (not returned)                        | Rs 50 booking credit        | Rs 50 off the first booking            | 10 rewards a month |
| Seller → seller     | New seller's **50th delivered** parcel                                    | Rs 1,000 delivery credit    | Rs 20 off each of the first 10 parcels | 10 sellers a year  |
| Rider → rider       | New rider's **100 deliveries** in 30 days, no COD shortfall, rating ≥ 4.5 | Rs 1,500 on the next payout | Rs 500 at 50 deliveries                | 5 riders a month   |

Why these numbers: Rs 50 is about a third of an intra-city delivery fee and well under the
Daraz per-install reward once the milestone is a real paid delivery. The seller reward (Rs 1,000
for 50 parcels, about Rs 20 a parcel) pays back inside the new seller's first month at our
margin. The rider reward sits below Careem's 2017 figure because our milestone is shorter and
our riders also earn per delivery.

Credits, not cash, for customers and sellers: a credit can only be spent on Raftaar deliveries,
which removes most of the reason to farm accounts. Rider rewards go through the normal payout
(with any tax the law requires).

## 4. Fraud rules

1. **Identity first.** Every account is tied to a verified phone (OTP). Sellers and riders also
   have CNIC (stored hashed) and a payout account (stored hashed).
2. **Self-referral blocked** when referrer and new person share any of: phone, CNIC hash, payout
   account hash, pickup address, or device. Shared Wi-Fi/IP alone is **not** a block (households
   and offices share networks); it only adds to a risk score.
3. **Ring detection.** Flag for review when: two people referred each other (A → B → A); one
   device, address or payout account appears across three or more referred accounts; or more
   than 5 referrals from one code reach the milestone in 24 hours.
4. **Hold and review.** Rewards wait 14 days after the milestone (covers returns and COD
   disputes), then release automatically unless flagged. Flagged rewards go to an admin queue;
   releasing one needs a second person (maker-checker, like payouts).
5. **Claw-back.** If the milestone parcel is later returned, refunded or found fraudulent, the
   unspent credit is reversed; riders' rewards are not paid until the hold ends.
6. **Audit.** Every code issue, link click (counted, not tracked personally), qualification,
   hold, release and reversal goes to the audit log.

## 5. How it would be built (T-074)

- `packages/domain`: milestone rules, caps, self-referral and ring checks, with tests (fraud
  tests must be blocked, per the task's done-when).
- Tables: referral codes, referrals (who, when, status), reward ledger entries (held, released,
  reversed); settings for amounts and caps editable by admin with two-person approval.
- Screens: share card with WhatsApp link on `/seller`, the rider app and the track page;
  `/admin/referrals` queue and settings.
- Public page only after launch: `/join?ref=CODE` pre-fills the code.

## 6. Decisions needed from the founder

1. The three reward amounts and caps above (or your own).
2. Credits for customers and sellers (recommended) or cash?
3. Hold period: 14 days?
4. Start with which group first: sellers (recommended, biggest value) or all three together?

## Sources

- [Daraz Dosti Program terms](https://www.daraz.pk/wow/i/pk/landingpage/tnc-daraz-dosti-program)
- [ProPakistani: Careem captain referral incentives (2017)](https://propakistani.pk/2017/09/23/recommend-captains-careem-get-cash-credit-incentives/)
- [TechJuice: Careem brings back captain bonuses](https://www.techjuice.pk/?p=143516)
- [Stripe: account and promotion abuse](https://stripe.com/resources/more/account-and-promotion-abuse)
- [Track360: preventing referral fraud](https://track360.io/learn/refer-a-friend-program-design/preventing-referral-fraud)
- [Persona: marketplace referral fraud](https://withpersona.com/blog/stop-online-marketplace-referral-fraud)
