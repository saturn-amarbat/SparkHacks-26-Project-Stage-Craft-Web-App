-- Run only in a disposable local database as the schema owner, after applying the schema.
-- The signup trigger creates the profiles. All test data is rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'renter@example.invalid', '{"full_name":"Renter"}'),
  ('10000000-0000-4000-8000-000000000002', 'owner@example.invalid', '{"full_name":"Owner"}');
insert into public.products (id, owner_id, name, description, category, rental_price_per_day, image_url)
  values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
          'Test', 'Test item', 'Prop', 12, '/test.jpg');

set local role anon;
do $$
begin
  if exists (select from public.profiles) then raise exception 'Anonymous profile read'; end if;
  if not exists (select from public.public_profiles where full_name = 'Owner') then
    raise exception 'Missing public projection';
  end if;
  if has_table_privilege('public.public_profiles', 'UPDATE') or
     exists (select from information_schema.columns where table_schema = 'public'
             and table_name = 'public_profiles' and column_name not in ('id','full_name','avatar_url')) then
    raise exception 'Unsafe public projection';
  end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  owner_uid constant uuid := '10000000-0000-4000-8000-000000000002';
  item constant uuid := '20000000-0000-4000-8000-000000000001';
  rental uuid;
begin
  if (select count(*) from public.profiles) <> 1 or
     not exists (select from public.profiles where id = auth.uid()) or
     not exists (select from public.public_profiles where id = owner_uid) or
     has_table_privilege('public.public_profiles', 'UPDATE') then
    raise exception 'Profile isolation failed';
  end if;
  update public.profiles set full_name = 'Allowed' where id = auth.uid();
  if not found then raise exception 'Self edit failed'; end if;
  begin
    update public.profiles set role = 'seller' where id = auth.uid();
    raise exception 'Client changed profile role';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.orders (buyer_id, status, total_amount) values (auth.uid(), 'paid', 1);
    raise exception 'Client created paid order';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.orders (buyer_id, total_amount) values (auth.uid(), -1);
    raise exception 'Client created negative order';
  exception when insufficient_privilege then null;
  end;
  insert into public.orders (buyer_id, total_amount) values (auth.uid(), 0);
  begin
    insert into public.rentals (product_id, owner_id, renter_id, start_date, end_date, total_price, status)
      values (item, owner_uid, auth.uid(), current_date, current_date, 12, 'confirmed');
    raise exception 'Client created confirmed rental';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.rentals (product_id, owner_id, renter_id, start_date, end_date, total_price)
      values (item, owner_uid, auth.uid(), current_date, current_date, 0);
    raise exception 'Client created zero price rental';
  exception when insufficient_privilege then null;
  end;
  insert into public.rentals (product_id, owner_id, renter_id, start_date, end_date, total_price)
    values (item, owner_uid, auth.uid(), current_date, current_date, 12) returning id into rental;
  begin
    update public.rentals set status = 'confirmed' where id = rental;
    raise exception 'Renter confirmed own rental';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.rentals set status = 'cancelled', total_price = 1 where id = rental;
    raise exception 'Renter changed price';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.rentals set status = 'cancelled', owner_id = auth.uid() where id = rental;
    raise exception 'Renter changed owner';
  exception when insufficient_privilege then null;
  end;
  update public.rentals set status = 'cancelled' where id = rental;
  if not found then raise exception 'Renter could not cancel'; end if;
  update public.rentals set status = 'pending' where id = rental;
  if found then raise exception 'Renter reopened cancelled request'; end if;
  insert into public.rentals (product_id, owner_id, renter_id, start_date, end_date, total_price)
    values (item, owner_uid, auth.uid(), current_date, current_date, 12);
end $$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  update public.rentals set status = 'confirmed'
    where owner_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Owner could not confirm'; end if;
  if exists (select from public.orders) then raise exception 'Other buyer orders exposed'; end if;
end $$;
rollback;
