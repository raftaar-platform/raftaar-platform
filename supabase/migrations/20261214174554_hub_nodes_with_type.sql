-- T-130: the hub app picks its mode (station or gateway) from the node type, so
-- my_hub_nodes() now also returns the type. Same access rule as before.
drop function public.my_hub_nodes();

create function public.my_hub_nodes()
returns table (id uuid, code text, city text, type text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.code, c.name, n.type::text
  from public.nodes n join public.cities c on c.id = n.city_id
  where n.id in (select private.my_node_ids())
     or private.has_any_role(array['super_admin', 'admin']::public.app_role[])
  order by n.code
$$;

revoke all on function public.my_hub_nodes() from public, anon;
grant execute on function public.my_hub_nodes() to authenticated;
