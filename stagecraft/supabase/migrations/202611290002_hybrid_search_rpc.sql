-- Incremental migration: SQL-level category filtering, calibrated default threshold,
-- and Hybrid Vector + Full-Text Reciprocal Rank Fusion (RRF) RPC.

create or replace function public.match_products (
  query_embedding vector(1536),
  match_threshold float default 0.38,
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
    p.id,
    p.name,
    p.description,
    p.category,
    p.rental_price_per_day,
    p.image_url,
    1 - (p.embedding <=> query_embedding) as similarity
  from public.products p
  where
    p.available = true
    and p.embedding is not null
    and (filter_category is null or p.category = filter_category)
    and 1 - (p.embedding <=> query_embedding) >= match_threshold
  order by p.embedding <=> query_embedding
  limit greatest(1, least(match_count, 50));
end;
$$;

create or replace function public.search_products_hybrid (
  query_text text,
  query_embedding vector(1536) default null,
  filter_category text default null,
  match_threshold float default 0.38,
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
    from public.products p, params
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
    from public.products p, params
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
  join public.products p on p.id = f.id
  order by f.rrf_score desc, f.similarity desc, f.fts_rank desc, p.name asc
  limit (select lim from params);
$$;

revoke all on function public.match_products(vector(1536), float, int, text) from public;
grant execute on function public.match_products(vector(1536), float, int, text) to authenticated, anon;

revoke all on function public.search_products_hybrid(text, vector(1536), text, float, int, int) from public;
grant execute on function public.search_products_hybrid(text, vector(1536), text, float, int, int) to authenticated, anon;
