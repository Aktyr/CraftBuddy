-- DEMO DATA для блока «Где купить».
-- Цены вымышленные, ссылки на магазины не заданы. Запускать только в
-- демонстрационном/тестовом проекте после основного seed.
-- Повторный запуск безопасен: магазины и предложения обновляются по ключам.

begin;

insert into public.stores (id, name, type, url, city) values
  ('11111111-1111-4111-8111-111111111111', 'Демо-маркет', 'online', null, 'Москва'),
  ('22222222-2222-4222-8222-222222222222', 'Тестовый магазин', 'offline', null, 'Санкт-Петербург'),
  ('33333333-3333-4333-8333-333333333333', 'Учебная лавка', 'online', null, 'Казань')
on conflict (id) do update set
  name = excluded.name,
  type = excluded.type,
  url = excluded.url,
  city = excluded.city;

insert into public.offers (beer_id, store_id, price, currency, volume_ml, url, in_stock)
select
  b.beer_id,
  v.store_id,
  v.price,
  'RUB',
  500,
  null,
  true
from (values
  ('4600000000017'::text, '11111111-1111-4111-8111-111111111111'::uuid, 249.90::numeric),
  ('4600000000017'::text, '22222222-2222-4222-8222-222222222222'::uuid, 229.00::numeric),
  ('4600000000017'::text, '33333333-3333-4333-8333-333333333333'::uuid, 259.00::numeric),
  ('4600000000024'::text, '11111111-1111-4111-8111-111111111111'::uuid, 319.00::numeric),
  ('4600000000024'::text, '22222222-2222-4222-8222-222222222222'::uuid, 299.00::numeric),
  ('4600000000031'::text, '11111111-1111-4111-8111-111111111111'::uuid, 149.90::numeric),
  ('4600000000031'::text, '22222222-2222-4222-8222-222222222222'::uuid, 139.00::numeric),
  ('4600000000031'::text, '33333333-3333-4333-8333-333333333333'::uuid, 159.00::numeric),
  ('4600000000048'::text, '11111111-1111-4111-8111-111111111111'::uuid, 189.00::numeric),
  ('4600000000055'::text, '11111111-1111-4111-8111-111111111111'::uuid, 289.00::numeric)
) as v(barcode, store_id, price)
join public.beer_barcodes b on b.barcode = v.barcode
on conflict (beer_id, store_id, volume_ml) do update set
  price = excluded.price,
  currency = excluded.currency,
  url = excluded.url,
  in_stock = excluded.in_stock,
  updated_at = timezone('utc', now());

commit;
