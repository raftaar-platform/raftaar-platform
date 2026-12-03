-- T-150: tiny public health probe for uptime monitors. Reveals nothing but "the database answers".
create function public.health_check() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('db', true, 'at', now());
$$;
revoke all on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated;
