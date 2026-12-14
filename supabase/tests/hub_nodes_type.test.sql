-- T-130: my_hub_nodes returns the node type; anon cannot call it.
do $$
begin
  if not exists (
    select 1 from information_schema.routines r
    join information_schema.parameters p on p.specific_name = r.specific_name
    where r.routine_schema = 'public' and r.routine_name = 'my_hub_nodes'
      and p.parameter_mode = 'OUT' and p.parameter_name = 'type'
  ) then
    raise exception 'my_hub_nodes must return a type column';
  end if;
  if has_function_privilege('anon', 'public.my_hub_nodes()', 'execute') then
    raise exception 'anon must not call my_hub_nodes';
  end if;
  if not has_function_privilege('authenticated', 'public.my_hub_nodes()', 'execute') then
    raise exception 'authenticated must call my_hub_nodes';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
