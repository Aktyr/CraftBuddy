create extension if not exists "pgcrypto";

create table if not exists public.beers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brewery text not null default '',
  style text not null default '',
  abv numeric(5,2),
  ibu integer,
  image_url text,
  source text,
  source_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.beer_barcodes (
  barcode text primary key,
  beer_id uuid not null references public.beers(id) on delete cascade,
  volume_ml integer,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.reviews (
  id text primary key,
  beer_id uuid references public.beers(id) on delete cascade,
  source text not null,
  author text not null default '',
  rating numeric(3,1),
  text text not null default '',
  published_at timestamptz,
  source_url text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'online',
  url text,
  city text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  beer_id uuid not null references public.beers(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  price numeric(12,2) not null,
  currency text not null default 'RUB',
  volume_ml integer,
  url text,
  in_stock boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (beer_id, store_id, volume_ml)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  weight_kg numeric(5,2),
  gender text,
  preferred_glass text,
  companion_skin text,
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.checkins (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  beer_id uuid references public.beers(id),
  payload jsonb not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

create index if not exists beer_barcodes_beer_id_idx on public.beer_barcodes(beer_id);
create index if not exists reviews_beer_id_idx on public.reviews(beer_id);
create index if not exists reviews_published_at_idx on public.reviews(published_at desc);
create index if not exists reviews_source_url_idx on public.reviews(source_url);
create index if not exists offers_beer_updated_idx on public.offers(beer_id, updated_at desc);
create index if not exists offers_beer_price_idx on public.offers(beer_id, price);
create index if not exists checkins_user_updated_idx on public.checkins(user_id, updated_at desc);

alter table public.beers enable row level security;
alter table public.beer_barcodes enable row level security;
alter table public.reviews enable row level security;
alter table public.stores enable row level security;
alter table public.offers enable row level security;
alter table public.profiles enable row level security;
alter table public.checkins enable row level security;

create policy "Public catalog read" on public.beers
  for select using (true);
create policy "Public barcodes read" on public.beer_barcodes
  for select using (true);
create policy "Public reviews read" on public.reviews
  for select using (true);
create policy "Public stores read" on public.stores
  for select using (true);
create policy "Public offers read" on public.offers
  for select using (true);

create policy "Profile owner read" on public.profiles
  for select using (auth.uid() = id);
create policy "Profile owner insert" on public.profiles
  for insert with check (auth.uid() = id);
create policy "Profile owner update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Profile owner delete" on public.profiles
  for delete using (auth.uid() = id);

create policy "Checkins owner read" on public.checkins
  for select using (auth.uid() = user_id);
create policy "Checkins owner insert" on public.checkins
  for insert with check (auth.uid() = user_id);
create policy "Checkins owner update" on public.checkins
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Checkins owner delete" on public.checkins
  for delete using (auth.uid() = user_id);
