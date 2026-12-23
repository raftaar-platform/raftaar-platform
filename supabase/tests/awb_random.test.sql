-- T-204: tracking numbers are random, valid and unique. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare v_a text; v_b text; v_n int; v_before bigint; v_c text;
begin
  select last_serial into v_before from private.awb_counters where country_code = 'PK';
  v_a := private.next_awb('PK');
  v_b := private.next_awb('PK');
  assert v_a ~ '^REPK[1-9][0-9]{9}$', 'format: ' || v_a;
  assert v_a <> v_b, 'two numbers differ';
  -- the last digit is the Luhn check of the 9-digit serial
  assert right(v_a, 1)::int = private.luhn_check_digit(substr(v_a, 5, 9)), 'check digit';
  -- not consecutive serials
  assert abs(substr(v_a, 5, 9)::bigint - substr(v_b, 5, 9)::bigint) <> 1, 'not sequential';
  assert (select last_serial from private.awb_counters where country_code = 'PK') = v_before + 2, 'counter counts';
  -- other countries keep their prefix
  v_c := private.next_awb('AE');
  assert v_c ~ '^REAE[1-9][0-9]{9}$', 'AE format';
  -- 200 in a row are all distinct
  select count(distinct x) into v_n from (select private.next_awb('PK') x from generate_series(1, 200)) s;
  assert v_n = 200, 'unique';
  raise exception 'ALL_TESTS_PASSED';
end $$;
