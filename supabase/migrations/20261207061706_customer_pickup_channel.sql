-- T-122 (ADR 0014): booking channel for ordinary customers booking a home pickup on the website.
alter type public.booking_channel add value if not exists 'customer_web';
