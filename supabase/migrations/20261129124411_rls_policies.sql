-- Row Level Security for the core schema (BR-08: RLS on every table).
-- Principle: deny by default; each role sees only its own seller or its own nodes.
-- State changes and privileged writes go through Edge Functions / RPCs (later tasks),
-- so authenticated users get read access only (plus updating their own name/locale).

alter table public.countries              enable row level security;
alter table public.cities                 enable row level security;
alter table public.nodes                  enable row level security;
alter table public.profiles               enable row level security;
alter table public.identity_documents     enable row level security;
alter table public.sellers                enable row level security;
alter table public.seller_payout_accounts enable row level security;
alter table public.role_assignments       enable row level security;
alter table public.riders                 enable row level security;
alter table public.parcel_transitions     enable row level security;
alter table public.parcels                enable row level security;
alter table public.parcel_events          enable row level security;
alter table public.audit_log              enable row level security;

-- Remove default broad grants; grant back only what each policy needs.
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- Reference data: readable by any signed-in user.
grant select on public.countries, public.cities, public.nodes, public.parcel_transitions to authenticated;
create policy countries_read on public.countries for select to authenticated using (true);
create policy cities_read on public.cities for select to authenticated using (true);
create policy nodes_read on public.nodes for select to authenticated using (true);
create policy transitions_read on public.parcel_transitions for select to authenticated using (true);

-- Profiles: own row; staff at the same node; admins all.
-- colleague_ids() is SECURITY DEFINER because role_assignments is itself RLS-limited
-- to the caller's own rows.
create function private.colleague_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ra.profile_id from public.role_assignments ra
  where ra.revoked_at is null and ra.node_id in (select private.my_node_ids());
$$;
revoke all on function private.colleague_ids() from public, anon;
grant execute on function private.colleague_ids() to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, preferred_locale) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select private.is_admin())
  or id in (select private.colleague_ids())
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Role assignments: see your own; admins see all. Writes only via admin RPC.
grant select on public.role_assignments to authenticated;
create policy roles_read on public.role_assignments for select to authenticated using (
  profile_id = (select auth.uid()) or (select private.is_admin())
);

-- Identity documents: owner sees own metadata; admins all. Never exposes the number.
grant select on public.identity_documents to authenticated;
create policy identity_docs_read on public.identity_documents for select to authenticated using (
  profile_id = (select auth.uid()) or (select private.is_admin())
);

-- Sellers: members see their seller; admins and finance see all.
grant select on public.sellers to authenticated;
create policy sellers_read on public.sellers for select to authenticated using (
  id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]))
);

-- Payout accounts: seller owner and finance only (last4 + vault reference, no numbers).
grant select on public.seller_payout_accounts to authenticated;
create policy payout_accounts_read on public.seller_payout_accounts for select to authenticated using (
  (seller_id in (select private.my_seller_ids())
     and (select private.has_any_role(array['seller_owner']::public.app_role[])))
  or (select private.has_any_role(array['super_admin', 'finance']::public.app_role[]))
);

-- Riders: self, staff at their node, admins.
grant select on public.riders to authenticated;
create policy riders_read on public.riders for select to authenticated using (
  profile_id = (select auth.uid())
  or home_node_id in (select private.my_node_ids())
  or (select private.is_admin())
);

-- Parcels: seller members see their own; node staff see parcels touching their node;
-- assigned rider sees theirs; admins and finance see all.
grant select on public.parcels to authenticated;
create policy parcels_read on public.parcels for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or origin_node_id in (select private.my_node_ids())
  or current_node_id in (select private.my_node_ids())
  or destination_node_id in (select private.my_node_ids())
  or assigned_rider_id = (select auth.uid())
  or (select private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]))
);

-- No direct INSERT/UPDATE on parcels for clients: bookings go through the booking
-- RPC (T-050), which prices the parcel server-side, so a seller can never set their
-- own delivery fee or skip validation.

-- Events: readable wherever the parcel is readable. Inserts via RPC only.
grant select on public.parcel_events to authenticated;
create policy parcel_events_read on public.parcel_events for select to authenticated using (
  exists (select 1 from public.parcels p where p.id = parcel_events.parcel_id)
);

-- Audit log: admins only.
grant select on public.audit_log to authenticated;
create policy audit_read on public.audit_log for select to authenticated using (
  (select private.is_admin())
);

-- Sequences behind identity columns: no direct use by clients.
revoke all on all sequences in schema public from anon, authenticated;
