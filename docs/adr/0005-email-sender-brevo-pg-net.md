# ADR 0005: Email delivery from the database via Brevo and pg_net

- Status: Accepted (founder decision, 29 Nov 2026: "free, cheap and best")
- Context: Release 1 is email-first (ADR 0002). Notifications are already queued in an
  outbox table; something must deliver them, OTP emails fastest.

## Decision

- Provider: **Brevo**, free plan (300 emails a day, about 9,000 a month, no card).
  Resend's free plan allows only 100 a day, which a busy pilot day could exceed with
  delivery codes alone. Amazon SES is cheaper at scale but needs more setup.
- Delivery runs inside Postgres: pg_cron every 20 seconds renders due emails from the
  `email_templates` table (Urdu and English, editable by admins) and posts them to the
  Brevo API with pg_net. Answers are reconciled on the next run.
- Delivery codes (`delivery_otp`) go first. Failures retry with exponential backoff
  (2, 4, 8, 16 minutes); after 5 tries the email is marked FAILED. No answer within
  10 minutes counts as a failed try.
- A rolling 24-hour cap (default 280) keeps us inside the free plan.
- The Brevo API key lives only in Supabase Vault as `brevo_api_key`. It is never in
  code, in GitHub or in chat. Sending is off (`email_settings.enabled = false`) until
  the domain is verified.

## Founder steps

1. Create a free Brevo account with the company email.
2. Senders, Domains & Dedicated IPs → add `raftaarexpress.pk`; send the DNS records
   it shows (they are public, not secret) so they can be added to the domain's DNS.
3. Create an API key (SMTP & API → API keys).
4. Supabase dashboard → Project Settings → Vault → new secret named `brevo_api_key`.
5. Admin turns sending on: `email_settings.enabled = true`.

## Consequences

- No extra server, function or service-role key is needed for email.
- Switching provider later means changing one function (`private.send_due_emails`)
  and its payload builder.
