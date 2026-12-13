alter table if exists public.reviews
  drop constraint if exists reviews_source_url_key;

drop index if exists public.reviews_source_url_key;

create index if not exists reviews_source_url_idx
  on public.reviews (source_url);
