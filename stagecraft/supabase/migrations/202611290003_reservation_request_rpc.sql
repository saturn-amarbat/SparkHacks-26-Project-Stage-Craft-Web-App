-- Incremental migration: Atomic server-authoritative reservation / quote request RPC.
-- Runs as SECURITY INVOKER under auth.uid() RLS across cart_items, orders, order_items, and rentals.

create or replace function public.submit_reservation_request (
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
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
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

  insert into public.orders (buyer_id, total_amount, status)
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
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.user_id = v_user_id
    order by ci.created_at asc
  loop
    v_start := coalesce(v_rec.rental_start_date, p_default_start_date);
    v_end := coalesce(v_rec.rental_end_date, p_default_end_date);
    v_days := (v_end - v_start) + 1;
    v_unit_price := round((v_rec.rental_price_per_day * v_days)::numeric, 2);
    v_line_total := round((v_rec.rental_price_per_day * v_days * v_rec.quantity)::numeric, 2);

    insert into public.order_items (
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
      insert into public.rentals (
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

  delete from public.cart_items where user_id = v_user_id;

  return query select v_order_id, v_subtotal, v_tax, v_total, v_item_count, 'pending'::text;
end;
$$;

revoke all on function public.submit_reservation_request(date, date) from public;
grant execute on function public.submit_reservation_request(date, date) to authenticated;
