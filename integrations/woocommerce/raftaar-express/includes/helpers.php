<?php
/**
 * Pure helpers for the Raftaar Express plugin (no WordPress calls), tested by tests/helpers-test.php.
 */

/** API keys rx_live_ + 40, webhook secrets whsec_ + 32 (letters and digits). */
function raftaar_secret_format_ok($v)
{
    return (bool) preg_match('/^(rx_live_[A-Za-z0-9]{40}|whsec_[A-Za-z0-9]{32})$/', (string) $v);
}

/** 0300-1234567, 923001234567 or +92 300 1234567 -> +923001234567 (Pakistan mobiles). */
function raftaar_pk_phone($raw)
{
    $d = preg_replace('/\D+/', '', (string) $raw);
    if (strpos($d, '0092') === 0) {
        $d = substr($d, 2);
    }
    if (strlen($d) === 11 && $d[0] === '0') {
        $d = '92' . substr($d, 1);
    }
    if (strlen($d) === 10 && $d[0] === '3') {
        $d = '92' . $d;
    }
    return '+' . $d;
}

/**
 * Check X-Raftaar-Signature "t=<unix>,v1=<hex>": HMAC-SHA256 of "<t>.<raw body>", at most
 * 5 minutes old, compared in constant time.
 */
function raftaar_signature_ok($header, $raw, $secret, $now)
{
    if (!preg_match('/t=(\d+),v1=([0-9a-f]{64})/', (string) $header, $m)) {
        return false;
    }
    if (abs((int) $now - (int) $m[1]) > 300) {
        return false;
    }
    return hash_equals(hash_hmac('sha256', $m[1] . '.' . $raw, $secret), $m[2]);
}

/** Total weight in grams from [quantity, weight_kg|null] lines; default for lines with none. */
function raftaar_weight_grams(array $lines, $default_grams)
{
    $g = 0;
    foreach ($lines as $l) {
        $kg = $l[1];
        $g += (int) $l[0] * ($kg ? (int) round(((float) $kg) * 1000) : (int) $default_grams);
    }
    return max(1, min(30000, $g));
}

/** Readable text for an API error code. */
function raftaar_error_text($code)
{
    $t = [
        'API_KEY_INVALID'     => 'the API key is wrong or revoked.',
        'SELLER_NOT_APPROVED' => 'your Raftaar seller account is not approved yet.',
        'UNKNOWN_CITY'        => 'we do not deliver to this city yet (check the city name).',
        'WEIGHT_OUT_OF_RANGE' => 'weight must be between 1 g and 30 kg.',
        'COD_OVER_LIMIT'      => 'the cash on delivery amount is above your limit.',
        'RATE_LIMITED'        => 'too many requests; try again in a minute.',
    ];
    return isset($t[$code]) ? $t[$code] : $code . '.';
}

/** Order note text for a parcel state. */
function raftaar_state_text($state)
{
    $t = [
        'CONFIRMED'        => 'booking confirmed.',
        'PICKED'           => 'parcel picked up.',
        'IN_HUB'           => 'parcel at the hub.',
        'IN_TRANSIT'       => 'parcel on its way to the destination city.',
        'DEST_HUB'         => 'parcel at the destination hub.',
        'OUT_FOR_DELIVERY' => 'out for delivery.',
        'DELIVERED'        => 'delivered.',
        'RETURNING'        => 'being returned to you.',
        'RETURNED'         => 'returned to you.',
        'CANCELLED'        => 'booking cancelled.',
    ];
    return isset($t[$state]) ? $t[$state] : 'status ' . $state . '.';
}

/**
 * The API body for a WooCommerce order (needs WooCommerce; kept here so the mapping is in one
 * place). Cash on delivery only when the order is paid by COD.
 */
function raftaar_parcel_from_order($order, $default_grams)
{
    $lines = [];
    foreach ($order->get_items() as $item) {
        $p = $item->get_product();
        $lines[] = [$item->get_quantity(), $p ? $p->get_weight() : null];
    }
    $first = $order->get_shipping_first_name() ?: $order->get_billing_first_name();
    $last = $order->get_shipping_last_name() ?: $order->get_billing_last_name();
    $addr = trim(implode(', ', array_filter([
        $order->get_shipping_address_1() ?: $order->get_billing_address_1(),
        $order->get_shipping_address_2() ?: $order->get_billing_address_2(),
    ])));
    $body = [
        'receiver_name'    => trim($first . ' ' . $last),
        'receiver_phone'   => raftaar_pk_phone($order->get_shipping_phone() ?: $order->get_billing_phone()),
        'receiver_address' => $addr,
        'city'             => $order->get_shipping_city() ?: $order->get_billing_city(),
        'weight_grams'     => raftaar_weight_grams($lines, $default_grams),
        'idempotency_key'  => substr('wc-' . substr(preg_replace('/[^A-Za-z0-9-]/', '', (string) wp_parse_url(home_url(), PHP_URL_HOST)), 0, 40) . '-' . $order->get_id(), 0, 64),
    ];
    if ($order->get_payment_method() === 'cod') {
        $body['cod_amount_minor'] = (int) round(((float) $order->get_total()) * 100);
    }
    if ($order->get_billing_email()) {
        $body['receiver_email'] = $order->get_billing_email();
    }
    return $body;
}
