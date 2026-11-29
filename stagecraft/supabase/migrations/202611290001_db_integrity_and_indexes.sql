-- Incremental migration: DB integrity, pgvector HNSW, weighted FTS GIN, order_items INSERT RLS,
-- and btree_gist rental overlap exclusion constraint. Safe to re-run on existing Supabase instances.

create extension if not exists "vector";
create extension if not exists "btree_gist";

-- 1. Weighted immutable FTS document helper + generated tsvector column + GIN index
create or replace function public.products_search_tsvector (
  p_name text,
  p_description text,
  p_category text,
  p_tags text[]
)
returns tsvector
language sql
immutable
parallel safe
set search_path = public, pg_temp
as $$
  select
    setweight(to_tsvector('english', coalesce(p_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(p_category, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(array_to_string(p_tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(p_description, '')), 'C');
$$;

alter table public.products
  add column if not exists search_tsv tsvector generated always as (
    public.products_search_tsvector(name, description, category, tags)
  ) stored;

create index if not exists products_embedding_hnsw_idx
  on public.products using hnsw (embedding vector_cosine_ops);

create index if not exists products_search_tsv_gin_idx
  on public.products using gin (search_tsv);

-- 2. Enforce valid rental date bounds and prevent overlapping blocking rentals at the DB layer
-- Pre-checks guard dirty dev databases with clear diagnostic errors before adding constraints.
do $$
declare
  v_invalid_count int;
  v_overlap_count int;
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'rentals_valid_dates_check'
      and conrelid = 'public.rentals'::regclass
  ) then
    select count(*)::int into v_invalid_count
    from public.rentals
    where start_date > end_date;

    if v_invalid_count > 0 then
      raise exception 'Cannot add rentals_valid_dates_check: % existing row(s) have start_date > end_date. Fix or cancel them before migrating.', v_invalid_count;
    end if;

    alter table public.rentals
      add constraint rentals_valid_dates_check check (start_date <= end_date);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'rentals_no_overlapping_active_dates'
      and conrelid = 'public.rentals'::regclass
  ) then
    select count(*)::int into v_overlap_count
    from public.rentals a
    join public.rentals b
      on a.product_id = b.product_id
     and a.id < b.id
     and a.status in ('pending', 'confirmed', 'active')
     and b.status in ('pending', 'confirmed', 'active')
     and daterange(a.start_date, a.end_date, '[]') && daterange(b.start_date, b.end_date, '[]');

    if v_overlap_count > 0 then
      raise exception 'Cannot add rentals_no_overlapping_active_dates: % overlapping active rental pair(s) exist. Cancel/resolve duplicates before migrating.', v_overlap_count;
    end if;

    alter table public.rentals
      add constraint rentals_no_overlapping_active_dates
      exclude using gist (
        product_id with =,
        daterange(start_date, end_date, '[]') with &&
      )
      where (status in ('pending', 'confirmed', 'active'));
  end if;
end $$;

-- 3. Complete order_items INSERT RLS policy scoped strictly to buyer's own orders
drop policy if exists "Users can view their own order items" on public.order_items;
create policy "Users can view their own order items"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders where id = order_items.order_id and buyer_id = auth.uid()
    )
  );

drop policy if exists "Users can insert their own order items" on public.order_items;
create policy "Users can insert their own order items"
  on public.order_items for insert
  with check (
    exists (
      select 1 from public.orders where id = order_items.order_id and buyer_id = auth.uid()
    )
  );

-- 4. Ensure profiles self-insert RLS policy and hardened SECURITY DEFINER search_path
drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 5. Make updated_at triggers idempotent
drop trigger if exists update_profiles_updated_at on public.profiles;
create trigger update_profiles_updated_at before update on public.profiles
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_products_updated_at on public.products;
create trigger update_products_updated_at before update on public.products
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_rentals_updated_at on public.rentals;
create trigger update_rentals_updated_at before update on public.rentals
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_gig_listings_updated_at on public.gig_listings;
create trigger update_gig_listings_updated_at before update on public.gig_listings
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_orders_updated_at on public.orders;
create trigger update_orders_updated_at before update on public.orders
  for each row execute procedure update_updated_at_column();

-- 6. Privacy-preserving availability check RPC (safe to re-run)
create or replace function public.check_product_availability (
  p_product_id uuid,
  p_start_date date,
  p_end_date date
)
returns table (
  available boolean,
  conflict_count int,
  next_available_after date
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_available boolean;
  v_conflict_count int;
  v_max_end date;
begin
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date then
    raise exception 'Invalid rental date range';
  end if;

  select p.available
    into v_product_available
    from public.products p
    where p.id = p_product_id;

  if v_product_available is null or v_product_available = false then
    return query select false, 0, null::date;
    return;
  end if;

  select count(*)::int, max(r.end_date)
    into v_conflict_count, v_max_end
    from public.rentals r
    where r.product_id = p_product_id
      and r.status in ('pending', 'confirmed', 'active')
      and r.start_date <= p_end_date
      and r.end_date >= p_start_date;

  return query select
    (v_conflict_count = 0),
    coalesce(v_conflict_count, 0),
    case when v_conflict_count > 0 then (v_max_end + 1) else null::date end;
end;
$$;

revoke all on function public.check_product_availability(uuid, date, date) from public;
grant execute on function public.check_product_availability(uuid, date, date) to authenticated, anon;
