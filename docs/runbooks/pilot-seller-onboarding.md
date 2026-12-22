# Pilot seller onboarding (T-201)

Goal: 10 to 20 sellers booking live on the two pilot corridors. Track everything on `/admin/pilot`.

1. Pick sellers who already send parcels on ISB/RWP and are easy to reach.
2. Add each on `/admin/pilot` with the email they will sign up with, WhatsApp number and city.
3. Press "Send invite on WhatsApp". The Urdu message links to their seller account.
4. Sit with them (call or visit) through onboarding: business profile, CNIC, NTN/STRN, payout account, submit KYC.
5. Review on `/admin/kyc`. Approve or ask for changes.
6. Migrate their data:
   - Open orders: put their current order list (Excel or WhatsApp) into the bulk CSV template (`/seller/book/bulk/template`), check it on `/seller/book/bulk` with them, then book.
   - Old, already delivered orders stay out: the platform starts from their first booking here.
   - Never paste their customers' data into chat, email threads or shared drives; it goes only into their own account.
7. Book the first pickup. The funnel shows "Booking live" once they book within the last 7 days.
8. Any seller at "Booked before" has not booked for 7 days: call them.

Done when `/admin/pilot` shows at least 10 sellers at "Booking live".
