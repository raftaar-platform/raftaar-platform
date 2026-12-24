<?php
/**
 * Plugin Name:       Raftaar Express for WooCommerce
 * Plugin URI:        https://raftaarexpress.pk
 * Description:       Book Raftaar Express deliveries from WooCommerce orders, with cash on delivery, tracking links and live status updates.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Raftaar Express
 * License:           GPL-2.0-or-later
 * Text Domain:       raftaar-express
 *
 * T-303 (ADR 0040). Uses the public booking API v1 (docs/api/v1.md):
 *   - "Book with Raftaar Express" order action -> POST /api/v1/parcels (order id as idempotency key,
 *     so pressing it twice books once);
 *   - tracking number and link saved on the order and added to the customer's emails;
 *   - signed webhooks -> order notes, and the order is completed when the parcel is delivered.
 */

if (!defined('ABSPATH')) {
    exit;
}

define('RAFTAAR_API', 'https://raftaarexpress.pk/api/v1');
require_once __DIR__ . '/includes/helpers.php';

/* ---------- Settings: API key and webhook secret ---------- */

add_action('admin_menu', function () {
    add_submenu_page('woocommerce', 'Raftaar Express', 'Raftaar Express', 'manage_woocommerce', 'raftaar-express', 'raftaar_settings_page');
});

add_action('admin_init', function () {
    register_setting('raftaar_express', 'raftaar_api_key', ['sanitize_callback' => 'raftaar_clean_secret']);
    register_setting('raftaar_express', 'raftaar_webhook_secret', ['sanitize_callback' => 'raftaar_clean_secret']);
    register_setting('raftaar_express', 'raftaar_default_weight', ['sanitize_callback' => 'absint']);
});

function raftaar_settings_page()
{
    if (!current_user_can('manage_woocommerce')) {
        return;
    }
    $hook = rest_url('raftaar/v1/webhook');
    ?>
    <div class="wrap">
        <h1>Raftaar Express</h1>
        <p>Make an API key and turn on webhooks at <a href="https://raftaarexpress.pk/seller/api" target="_blank" rel="noopener">raftaarexpress.pk/seller/api</a>.
            Use this as your webhook address: <code><?php echo esc_html($hook); ?></code></p>
        <form method="post" action="options.php">
            <?php settings_fields('raftaar_express'); ?>
            <table class="form-table">
                <tr><th><label for="raftaar_api_key">API key</label></th>
                    <td><input type="password" id="raftaar_api_key" name="raftaar_api_key" class="regular-text" autocomplete="off"
                               placeholder="<?php echo get_option('raftaar_api_key') ? esc_attr__('Saved — paste a new key to replace', 'raftaar-express') : 'rx_live_…'; ?>"></td></tr>
                <tr><th><label for="raftaar_webhook_secret">Webhook secret</label></th>
                    <td><input type="password" id="raftaar_webhook_secret" name="raftaar_webhook_secret" class="regular-text" autocomplete="off"
                               placeholder="<?php echo get_option('raftaar_webhook_secret') ? esc_attr__('Saved — paste a new secret to replace', 'raftaar-express') : 'whsec_…'; ?>"></td></tr>
                <tr><th><label for="raftaar_default_weight">Weight if a product has none (grams)</label></th>
                    <td><input type="number" min="1" max="30000" id="raftaar_default_weight" name="raftaar_default_weight"
                               value="<?php echo esc_attr((string) (get_option('raftaar_default_weight') ?: 500)); ?>"></td></tr>
            </table>
            <?php submit_button(); ?>
        </form>
    </div>
    <?php
}

/** Keep the saved value when the field is left empty; accept only our key formats. */
function raftaar_clean_secret($value)
{
    $value = trim((string) $value);
    $option = current_filter() === 'sanitize_option_raftaar_webhook_secret' ? 'raftaar_webhook_secret' : 'raftaar_api_key';
    if ($value === '') {
        return get_option($option, '');
    }
    return raftaar_secret_format_ok($value) ? $value : get_option($option, '');
}

/* ---------- Order action: book the parcel ---------- */

add_filter('woocommerce_order_actions', function ($actions) {
    $actions['raftaar_book'] = 'Book with Raftaar Express';
    return $actions;
});

add_action('woocommerce_order_action_raftaar_book', 'raftaar_book_order');

function raftaar_book_order($order)
{
    if ($order->get_meta('_raftaar_awb')) {
        $order->add_order_note('Raftaar Express: already booked (' . $order->get_meta('_raftaar_awb') . ').');
        return;
    }
    $key = get_option('raftaar_api_key');
    if (!$key) {
        $order->add_order_note('Raftaar Express: add your API key under WooCommerce → Raftaar Express first.');
        return;
    }
    $body = raftaar_parcel_from_order($order, (int) (get_option('raftaar_default_weight') ?: 500));
    $res = wp_remote_post(RAFTAAR_API . '/parcels', [
        'timeout' => 20,
        'headers' => ['Authorization' => 'Bearer ' . $key, 'Content-Type' => 'application/json'],
        'body'    => wp_json_encode($body),
    ]);
    if (is_wp_error($res)) {
        $order->add_order_note('Raftaar Express: could not reach the server. Try again in a minute.');
        return;
    }
    $data = json_decode(wp_remote_retrieve_body($res), true);
    $code = (int) wp_remote_retrieve_response_code($res);
    if ($code >= 200 && $code < 300 && !empty($data['awb'])) {
        $order->update_meta_data('_raftaar_awb', sanitize_text_field($data['awb']));
        $order->update_meta_data('_raftaar_tracking_url', esc_url_raw($data['tracking_url']));
        $order->add_order_note('Raftaar Express: booked ' . $data['awb'] . ' (fee Rs ' . number_format(((int) $data['total_minor']) / 100) . ').');
        $order->save();
        return;
    }
    $err = isset($data['error']['code']) ? sanitize_text_field($data['error']['code']) : 'HTTP ' . $code;
    $order->add_order_note('Raftaar Express: not booked — ' . raftaar_error_text($err));
}

/* ---------- Tracking link for the customer ---------- */

add_action('woocommerce_email_order_meta', function ($order, $sent_to_admin) {
    $url = $order->get_meta('_raftaar_tracking_url');
    if ($url) {
        echo '<p>Track your parcel: <a href="' . esc_url($url) . '">' . esc_html($order->get_meta('_raftaar_awb')) . '</a></p>';
    }
}, 10, 2);

add_action('woocommerce_order_details_after_order_table', function ($order) {
    $url = $order->get_meta('_raftaar_tracking_url');
    if ($url) {
        echo '<p>Track your parcel: <a href="' . esc_url($url) . '">' . esc_html($order->get_meta('_raftaar_awb')) . '</a></p>';
    }
});

/* ---------- Webhook: status updates from Raftaar Express ---------- */

add_action('rest_api_init', function () {
    register_rest_route('raftaar/v1', '/webhook', [
        'methods'             => 'POST',
        'callback'            => 'raftaar_webhook',
        'permission_callback' => '__return_true', // checked by signature below
    ]);
});

function raftaar_webhook(WP_REST_Request $req)
{
    $secret = get_option('raftaar_webhook_secret');
    $raw = $req->get_body();
    if (!$secret || !raftaar_signature_ok((string) $req->get_header('x_raftaar_signature'), $raw, $secret, time())) {
        return new WP_REST_Response(['error' => 'bad signature'], 401);
    }
    $event = json_decode($raw, true);
    $awb = isset($event['data']['awb']) ? sanitize_text_field($event['data']['awb']) : '';
    $state = isset($event['data']['state']) ? sanitize_text_field($event['data']['state']) : '';
    if (!$awb || !$state) {
        return new WP_REST_Response(['ok' => true], 200);
    }
    $orders = wc_get_orders(['limit' => 1, 'meta_key' => '_raftaar_awb', 'meta_value' => $awb]);
    if (!$orders) {
        return new WP_REST_Response(['ok' => true], 200);
    }
    $order = $orders[0];
    $id = isset($event['id']) ? sanitize_text_field($event['id']) : '';
    $seen = (array) $order->get_meta('_raftaar_seen');
    if ($id && in_array($id, $seen, true)) {
        return new WP_REST_Response(['ok' => true, 'repeat' => true], 200);
    }
    $order->update_meta_data('_raftaar_seen', array_slice(array_merge($seen, [$id]), -50));
    $order->update_meta_data('_raftaar_state', $state);
    $order->add_order_note('Raftaar Express: ' . raftaar_state_text($state));
    if ($state === 'DELIVERED' && $order->has_status(['processing', 'on-hold'])) {
        $order->update_status('completed', 'Delivered by Raftaar Express.');
    }
    $order->save();
    return new WP_REST_Response(['ok' => true], 200);
}
