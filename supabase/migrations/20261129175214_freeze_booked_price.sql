-- T-025: once a parcel is confirmed, its price snapshot cannot change.
create function private.parcels_price_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.state <> 'BOOKED' and (
       new.pricing_rule_set_id is distinct from old.pricing_rule_set_id
    or new.price_breakdown is distinct from old.price_breakdown
    or new.delivery_fee_minor is distinct from old.delivery_fee_minor) then
    raise exception 'PRICE_FROZEN: a confirmed parcel keeps the price it was booked with'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger parcels_price_freeze before update on public.parcels
  for each row execute function private.parcels_price_freeze();
