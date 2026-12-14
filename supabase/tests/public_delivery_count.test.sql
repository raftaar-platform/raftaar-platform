-- T-167: the public counter returns a number and anon may call it.
do $$
declare
  n bigint;
begin
  n := public.public_delivery_count();
  if n is null or n < 0 then
    raise exception 'counter must be a non-negative number, got %', n;
  end if;
  if not has_function_privilege('anon', 'public.public_delivery_count()', 'execute') then
    raise exception 'anon must be able to call public_delivery_count';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
