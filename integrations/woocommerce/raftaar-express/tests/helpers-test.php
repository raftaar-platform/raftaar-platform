<?php
// Run: php integrations/woocommerce/raftaar-express/tests/helpers-test.php
require __DIR__ . '/../includes/helpers.php';

$fail = 0;
function check($ok, $what)
{
    global $fail;
    echo ($ok ? "ok   " : "FAIL ") . $what . "\n";
    if (!$ok) {
        $fail++;
    }
}

check(raftaar_pk_phone('0300-1234567') === '+923001234567', 'phone 0300-…');
check(raftaar_pk_phone('+92 300 1234567') === '+923001234567', 'phone +92 …');
check(raftaar_pk_phone('00923001234567') === '+923001234567', 'phone 0092…');
check(raftaar_pk_phone('3001234567') === '+923001234567', 'phone 300…');

check(raftaar_secret_format_ok('rx_live_' . str_repeat('A', 40)), 'key format');
check(raftaar_secret_format_ok('whsec_' . str_repeat('b', 32)), 'secret format');
check(!raftaar_secret_format_ok('rx_live_short'), 'bad key refused');

$secret = 'whsec_' . str_repeat('c', 32);
$body = '{"id":"1","type":"parcel.state_changed","data":{"awb":"REPK4829135708","state":"DELIVERED"}}';
$t = 1766580000;
$sig = 't=' . $t . ',v1=' . hash_hmac('sha256', $t . '.' . $body, $secret);
check(raftaar_signature_ok($sig, $body, $secret, $t + 10), 'good signature');
check(!raftaar_signature_ok($sig, $body . ' ', $secret, $t + 10), 'changed body refused');
check(!raftaar_signature_ok($sig, $body, $secret, $t + 400), 'old signature refused');
check(!raftaar_signature_ok('nonsense', $body, $secret, $t), 'missing signature refused');

check(raftaar_weight_grams([[2, '0.25'], [1, null]], 500) === 1000, 'weight with default');
check(raftaar_weight_grams([[100, '1']], 500) === 30000, 'weight capped at 30 kg');
check(raftaar_error_text('UNKNOWN_CITY') !== 'UNKNOWN_CITY.', 'error text');
check(raftaar_state_text('DELIVERED') === 'delivered.', 'state text');

exit($fail ? 1 : 0);
