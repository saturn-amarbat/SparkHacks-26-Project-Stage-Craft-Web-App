begin;
set local search_path = public, pg_temp;

-- RLS Policies for profiles (idempotent)
drop policy if exists "Public profiles are viewable by everyone" on profiles;
drop policy if exists "Read own profile" on profiles;
create policy "Read own profile" on profiles for select
  to authenticated using (auth.uid() = id);

-- Deliberately owner-executed projection. Never grant DML on this updatable view.
create or replace view public.public_profiles with (security_barrier = true) as
  select id, full_name, avatar_url from public.profiles;
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

create or replace function public.protect_profile_role()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') and new.role is distinct from old.role then
    raise exception 'Profile role is managed by the server' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger protect_profile_role before update on public.profiles
  for each row execute function public.protect_profile_role();

drop policy if exists "Users can insert their own profile" on profiles;
create policy "Users can insert their own profile"
  on profiles for insert
  with check (auth.uid() = id and role = 'buyer');

drop policy if exists "Users can update own profile" on profiles;
create policy "Users can update own profile"
  on profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- RLS Policies for products (idempotent)
drop policy if exists "Products are viewable by everyone" on products;
create policy "Products are viewable by everyone"
  on products for select
  using (true);

drop policy if exists "Users can insert their own products" on products;
create policy "Users can insert their own products"
  on products for insert
  with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own products" on products;
create policy "Users can update their own products"
  on products for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users can delete their own products" on products;
create policy "Users can delete their own products"
  on products for delete
  using (auth.uid() = owner_id);

-- RLS Policies for rentals (idempotent)
drop policy if exists "Users can view their own rentals" on rentals;
create policy "Users can view their own rentals"
  on rentals for select
  using (auth.uid() = renter_id or auth.uid() = owner_id);

drop policy if exists "Users can create rentals" on rentals;
create policy "Users can create rentals"
  on rentals for insert
  with check (
    auth.uid() = renter_id and status = 'pending' and total_price > 0
    and total_price <> 'NaN'::numeric
    and exists (select 1 from public.products p where p.id = rentals.product_id
                and p.owner_id = rentals.owner_id and p.available)
  );

drop policy if exists "Renters and owners can update rentals" on rentals;
drop policy if exists "Renters can cancel pending rentals" on rentals;
create policy "Renters can cancel pending rentals" on rentals for update
  using (auth.uid() = renter_id and status = 'pending')
  with check (auth.uid() = renter_id and status = 'cancelled');

drop policy if exists "Owners can manage rental status" on rentals;
create policy "Owners can manage rental status" on rentals for update
  using (auth.uid() = owner_id and auth.uid() <> renter_id)
  with check (auth.uid() = owner_id and auth.uid() <> renter_id and status is not null);

-- Permissive RLS policies combine with OR. Compare the original and proposed rows too.
create or replace function public.protect_rental_update()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') then
    if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status')
       or (auth.uid() = old.renter_id and
           (old.status is distinct from 'pending' or new.status is distinct from 'cancelled')) then
      raise exception 'Invalid rental update' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
-- Runs before update_rentals_updated_at (alphabetical trigger order).
create or replace trigger protect_rental_update before update on public.rentals
  for each row execute function public.protect_rental_update();

-- RLS Policies for cart_items (idempotent)
drop policy if exists "Users can view their own cart" on cart_items;
create policy "Users can view their own cart"
  on cart_items for select
  using (auth.uid() = user_id);

drop policy if exists "Users can add to their own cart" on cart_items;
create policy "Users can add to their own cart"
  on cart_items for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own cart" on cart_items;
create policy "Users can update their own cart"
  on cart_items for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete from their own cart" on cart_items;
create policy "Users can delete from their own cart"
  on cart_items for delete
  using (auth.uid() = user_id);

-- RLS Policies for gig_listings (idempotent)
drop policy if exists "Gig listings are viewable by everyone" on gig_listings;
create policy "Gig listings are viewable by everyone"
  on gig_listings for select
  using (true);

drop policy if exists "Users can create gig listings" on gig_listings;
create policy "Users can create gig listings"
  on gig_listings for insert
  with check (auth.uid() = posted_by);

drop policy if exists "Users can update their own gig listings" on gig_listings;
create policy "Users can update their own gig listings"
  on gig_listings for update
  using (auth.uid() = posted_by)
  with check (auth.uid() = posted_by);

drop policy if exists "Users can delete their own gig listings" on gig_listings;
create policy "Users can delete their own gig listings"
  on gig_listings for delete
  using (auth.uid() = posted_by);

-- RLS Policies for orders (idempotent)
drop policy if exists "Users can view their own orders" on orders;
create policy "Users can view their own orders"
  on orders for select
  using (auth.uid() = buyer_id);

drop policy if exists "Users can create orders" on orders;
create policy "Users can create orders"
  on orders for insert
  with check (auth.uid() = buyer_id and status = 'pending' and total_amount >= 0
              and total_amount <> 'NaN'::numeric);

-- Function to update updated_at timestamp
create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$ language plpgsql set search_path = public, pg_temp;

notify pgrst, 'reload schema';
commit;
