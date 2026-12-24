=== Raftaar Express for WooCommerce ===
Requires at least: 6.0
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later

Book Raftaar Express deliveries (Pakistan) from WooCommerce orders.

== Setup ==
1. On raftaarexpress.pk/seller/api make an API key, then turn on webhooks with the address shown
   on WooCommerce → Raftaar Express.
2. Paste the API key and the webhook secret on WooCommerce → Raftaar Express and save.

== Use ==
Open an order → Order actions → "Book with Raftaar Express". The tracking number and link are
saved on the order and shown to the customer. Cash on delivery is collected for COD orders.
Status updates arrive as order notes; delivered orders are marked completed.
