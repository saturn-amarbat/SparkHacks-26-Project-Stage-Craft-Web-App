-- Enable necessary extensions
create extension if not exists "uuid-ossp";
create extension if not exists "vector";
create extension if not exists "btree_gist";

-- Immutable helper for weighted PostgreSQL Full-Text Search document on products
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

-- Create profiles table
create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  email text unique not null,
  full_name text,
  avatar_url text,
  bio text,
  role text check (role in ('buyer', 'seller', 'both')) default 'buyer',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create products table
create table if not exists products (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  description text not null,
  category text check (category in ('Costume', 'Prop', 'Equipment')) not null,
  tags text[] default '{}',
  rental_price_per_day numeric(10, 2) not null,
  purchase_price numeric(10, 2),
  image_url text not null,
  owner_id uuid references profiles(id) on delete cascade not null,
  available boolean default true,
  embedding vector(1536), -- For semantic search
  search_tsv tsvector generated always as (
    public.products_search_tsvector(name, description, category, tags)
  ) stored,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create rentals table
create table if not exists rentals (
  id uuid default uuid_generate_v4() primary key,
  product_id uuid references products(id) on delete cascade not null,
  renter_id uuid references profiles(id) on delete cascade not null,
  owner_id uuid references profiles(id) on delete cascade not null,
  start_date date not null,
  end_date date not null,
  total_price numeric(10, 2) not null,
  status text check (status in ('pending', 'confirmed', 'active', 'completed', 'cancelled')) default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint rentals_valid_dates_check check (start_date <= end_date),
  constraint rentals_no_overlapping_active_dates exclude using gist (
    product_id with =,
    daterange(start_date, end_date, '[]') with &&
  ) where (status in ('pending', 'confirmed', 'active'))
);

-- Create cart_items table
create table if not exists cart_items (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id) on delete cascade not null,
  product_id uuid references products(id) on delete cascade not null,
  quantity integer default 1 check (quantity > 0),
  rental_start_date date,
  rental_end_date date,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create gig_listings table (for social networking feature)
create table if not exists gig_listings (
  id uuid default uuid_generate_v4() primary key,
  title text not null,
  description text not null,
  production_type text not null,
  role_name text,
  location text not null,
  audition_date date,
  performance_dates text,
  posted_by uuid references profiles(id) on delete cascade not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create orders table
create table if not exists orders (
  id uuid default uuid_generate_v4() primary key,
  buyer_id uuid references profiles(id) on delete cascade not null,
  total_amount numeric(10, 2) not null,
  status text check (status in ('pending', 'paid', 'shipped', 'delivered', 'cancelled')) default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create order_items table
create table if not exists order_items (
  id uuid default uuid_generate_v4() primary key,
  order_id uuid references orders(id) on delete cascade not null,
  product_id uuid references products(id) on delete cascade not null,
  quantity integer default 1 check (quantity > 0),
  price_per_item numeric(10, 2) not null,
  is_rental boolean default false,
  rental_start_date date,
  rental_end_date date,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create indexes for relational lookups, pgvector semantic search, and FTS
create index if not exists products_owner_id_idx on products(owner_id);
create index if not exists products_category_idx on products(category);
create index if not exists products_embedding_hnsw_idx on products using hnsw (embedding vector_cosine_ops);
create index if not exists products_search_tsv_gin_idx on products using gin (search_tsv);
create index if not exists rentals_product_id_idx on rentals(product_id);
create index if not exists rentals_renter_id_idx on rentals(renter_id);
create index if not exists rentals_dates_idx on rentals(start_date, end_date);
create index if not exists cart_items_user_id_idx on cart_items(user_id);
create index if not exists gig_listings_posted_by_idx on gig_listings(posted_by);

-- Create function for semantic search (with SQL-level category filter)
create or replace function match_products (
  query_embedding vector(1536),
  match_threshold float default 0.58,
  match_count int default 5,
  filter_category text default null
)
returns table (
  id uuid,
  name text,
  description text,
  category text,
  rental_price_per_day numeric,
  image_url text,
  similarity float
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  return query
  select
    products.id,
    products.name,
    products.description,
    products.category,
    products.rental_price_per_day,
    products.image_url,
    1 - (products.embedding <=> query_embedding) as similarity
  from products
  where
    products.available = true
    and products.embedding is not null
    and (filter_category is null or products.category = filter_category)
    and 1 - (products.embedding <=> query_embedding) >= match_threshold
  order by products.embedding <=> query_embedding
  limit greatest(1, least(match_count, 50));
end;
$$;

-- Hybrid semantic + PostgreSQL FTS search using Reciprocal Rank Fusion (RRF)
create or replace function search_products_hybrid (
  query_text text,
  query_embedding vector(1536) default null,
  filter_category text default null,
  match_threshold float default 0.58,
  match_count int default 5,
  rrf_k int default 60
)
returns table (
  id uuid,
  name text,
  description text,
  category text,
  tags text[],
  rental_price_per_day numeric,
  purchase_price numeric,
  image_url text,
  available boolean,
  similarity float,
  fts_rank float,
  rrf_score float
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with params as (
    select
      greatest(1, least(coalesce(match_count, 5), 50)) as lim,
      greatest(1, coalesce(rrf_k, 60)) as k,
      nullif(trim(coalesce(query_text, '')), '') as clean_query,
      case
        when nullif(trim(coalesce(query_text, '')), '') is not null
        then websearch_to_tsquery('english', trim(query_text))
        else null::tsquery
      end as tsq
  ),
  semantic_hits as (
    select
      p.id,
      (1 - (p.embedding <=> query_embedding))::float as similarity,
      row_number() over (order by p.embedding <=> query_embedding) as sem_rank
    from products p, params
    where
      query_embedding is not null
      and p.available = true
      and p.embedding is not null
      and (filter_category is null or p.category = filter_category)
      and (1 - (p.embedding <=> query_embedding)) >= match_threshold
    order by p.embedding <=> query_embedding
    limit (select greatest(lim * 4, 20) from params)
  ),
  lexical_hits as (
    select
      p.id,
      ts_rank_cd(p.search_tsv, params.tsq)::float as fts_rank,
      row_number() over (order by ts_rank_cd(p.search_tsv, params.tsq) desc, p.created_at desc) as lex_rank
    from products p, params
    where
      params.tsq is not null
      and p.available = true
      and (filter_category is null or p.category = filter_category)
      and p.search_tsv @@ params.tsq
    order by fts_rank desc, p.created_at desc
    limit (select greatest(lim * 4, 20) from params)
  ),
  fused as (
    select
      coalesce(s.id, l.id) as id,
      coalesce(s.similarity, 0.0)::float as similarity,
      coalesce(l.fts_rank, 0.0)::float as fts_rank,
      (
        coalesce(1.0 / ((select k from params) + s.sem_rank), 0.0) +
        coalesce(1.0 / ((select k from params) + l.lex_rank), 0.0)
      )::float as rrf_score
    from semantic_hits s
    full outer join lexical_hits l on s.id = l.id
  )
  select
    p.id,
    p.name,
    p.description,
    p.category,
    p.tags,
    p.rental_price_per_day,
    p.purchase_price,
    p.image_url,
    p.available,
    f.similarity,
    f.fts_rank,
    f.rrf_score
  from fused f
  join products p on p.id = f.id
  order by f.rrf_score desc, f.similarity desc, f.fts_rank desc, p.name asc
  limit (select lim from params);
$$;

revoke all on function match_products(vector(1536), float, int, text) from public;
grant execute on function match_products(vector(1536), float, int, text) to authenticated, anon;

revoke all on function search_products_hybrid(text, vector(1536), text, float, int, int) from public;
grant execute on function search_products_hybrid(text, vector(1536), text, float, int, int) to authenticated, anon;

-- Create privacy-preserving availability check RPC (avoids exposing renter_id/owner_id PII)
create or replace function check_product_availability (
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
    from products p
    where p.id = p_product_id;

  if v_product_available is null or v_product_available = false then
    return query select false, 0, null::date;
    return;
  end if;

  select count(*)::int, max(r.end_date)
    into v_conflict_count, v_max_end
    from rentals r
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

revoke all on function check_product_availability(uuid, date, date) from public;
grant execute on function check_product_availability(uuid, date, date) to authenticated, anon;

-- Atomic server-authoritative reservation / quote request RPC (runs under auth.uid() RLS)
create or replace function submit_reservation_request (
  p_default_start_date date default timezone('utc'::text, now())::date,
  p_default_end_date date default timezone('utc'::text, now())::date
)
returns table (
  order_id uuid,
  subtotal numeric,
  estimated_tax numeric,
  total_amount numeric,
  item_count int,
  status text
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_subtotal numeric(10, 2) := 0;
  v_tax numeric(10, 2) := 0;
  v_total numeric(10, 2) := 0;
  v_item_count int := 0;
  v_start date;
  v_end date;
  v_days int;
  v_unit_price numeric(10, 2);
  v_line_total numeric(10, 2);
  v_rec record;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED: Please sign in to submit a reservation request.'
      using errcode = '42501';
  end if;

  if p_default_start_date is null or p_default_end_date is null or p_default_start_date > p_default_end_date then
    raise exception 'INVALID_DATE_RANGE: Default end date must be on or after start date.'
      using errcode = '22023';
  end if;

  for v_rec in
    select
      ci.id as cart_item_id,
      ci.product_id,
      ci.quantity,
      ci.rental_start_date,
      ci.rental_end_date,
      p.name as product_name,
      p.owner_id,
      p.rental_price_per_day,
      p.available
    from cart_items ci
    join products p on p.id = ci.product_id
    where ci.user_id = v_user_id
    order by ci.created_at asc
    for update of ci
  loop
    if v_rec.available is distinct from true then
      raise exception 'UNAVAILABLE_PRODUCT: "%" is currently unavailable.', v_rec.product_name
        using errcode = 'P0001';
    end if;

    v_start := coalesce(v_rec.rental_start_date, p_default_start_date);
    v_end := coalesce(v_rec.rental_end_date, p_default_end_date);

    if v_start > v_end then
      raise exception 'INVALID_DATE_RANGE: "%" has invalid rental dates (% to %).', v_rec.product_name, v_start, v_end
        using errcode = '22023';
    end if;

    v_days := (v_end - v_start) + 1;
    v_line_total := round((v_rec.rental_price_per_day * v_days * v_rec.quantity)::numeric, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_item_count := v_item_count + v_rec.quantity;
  end loop;

  if v_item_count = 0 then
    raise exception 'EMPTY_CART: Your cart is empty.'
      using errcode = 'P0002';
  end if;

  v_tax := round((v_subtotal * 0.08)::numeric, 2);
  v_total := v_subtotal + v_tax;

  insert into orders (buyer_id, total_amount, status)
  values (v_user_id, v_total, 'pending')
  returning id into v_order_id;

  for v_rec in
    select
      ci.product_id,
      ci.quantity,
      ci.rental_start_date,
      ci.rental_end_date,
      p.name as product_name,
      p.owner_id,
      p.rental_price_per_day
    from cart_items ci
    join products p on p.id = ci.product_id
    where ci.user_id = v_user_id
    order by ci.created_at asc
  loop
    v_start := coalesce(v_rec.rental_start_date, p_default_start_date);
    v_end := coalesce(v_rec.rental_end_date, p_default_end_date);
    v_days := (v_end - v_start) + 1;
    v_unit_price := round((v_rec.rental_price_per_day * v_days)::numeric, 2);
    v_line_total := round((v_rec.rental_price_per_day * v_days * v_rec.quantity)::numeric, 2);

    insert into order_items (
      order_id,
      product_id,
      quantity,
      price_per_item,
      is_rental,
      rental_start_date,
      rental_end_date
    )
    values (
      v_order_id,
      v_rec.product_id,
      v_rec.quantity,
      v_unit_price,
      true,
      v_start,
      v_end
    );

    begin
      insert into rentals (
        product_id,
        renter_id,
        owner_id,
        start_date,
        end_date,
        total_price,
        status
      )
      values (
        v_rec.product_id,
        v_user_id,
        v_rec.owner_id,
        v_start,
        v_end,
        v_line_total,
        'pending'
      );
    exception
      when exclusion_violation then
        raise exception 'RESERVATION_CONFLICT: "%" is already reserved for overlapping dates (% to %).',
          v_rec.product_name, v_start, v_end
          using errcode = '23P01';
    end;
  end loop;

  delete from cart_items where user_id = v_user_id;

  return query select v_order_id, v_subtotal, v_tax, v_total, v_item_count, 'pending'::text;
end;
$$;

revoke all on function submit_reservation_request(date, date) from public;
grant execute on function submit_reservation_request(date, date) to authenticated;

-- Enable Row Level Security
alter table profiles enable row level security;
alter table products enable row level security;
alter table rentals enable row level security;
alter table cart_items enable row level security;
alter table gig_listings enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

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

-- RLS Policies for order_items (idempotent)
drop policy if exists "Users can view their own order items" on order_items;
create policy "Users can view their own order items"
  on order_items for select
  using (
    exists (
      select 1 from orders where id = order_items.order_id and buyer_id = auth.uid()
    )
  );

drop policy if exists "Users can insert their own order items" on order_items;
create policy "Users can insert their own order items"
  on order_items for insert
  with check (
    exists (
      select 1 from orders where id = order_items.order_id and buyer_id = auth.uid()
    )
  );

-- Function to automatically create profile on signup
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

-- Trigger to create profile on user signup
create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Function to update updated_at timestamp
create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$ language plpgsql set search_path = public, pg_temp;

-- Triggers for updated_at (idempotent)
drop trigger if exists update_profiles_updated_at on profiles;
create trigger update_profiles_updated_at before update on profiles
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_products_updated_at on products;
create trigger update_products_updated_at before update on products
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_rentals_updated_at on rentals;
create trigger update_rentals_updated_at before update on rentals
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_gig_listings_updated_at on gig_listings;
create trigger update_gig_listings_updated_at before update on gig_listings
  for each row execute procedure update_updated_at_column();

drop trigger if exists update_orders_updated_at on orders;
create trigger update_orders_updated_at before update on orders
  for each row execute procedure update_updated_at_column();
