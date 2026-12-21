-- T-167: the public counter returns a number and anon may call it.
do $$
declare
  n bigint;
begin
  n := public.public_delivery_count();
  if n is null or n < 0 then
    raise exception 'counter must be a non-negative number, got %', n;
  end if;
  -- T-173: deliveries before the platform (from 22 Jan 2020) are included.
  if n < (select value from public.site_counters where key = 'deliveries_before_platform') then
    raise exception 'counter must include deliveries before the platform, got %', n;
  end if;
  if not has_function_privilege('anon', 'public.public_delivery_count()', 'execute') then
    raise exception 'anon must be able to call public_delivery_count';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
