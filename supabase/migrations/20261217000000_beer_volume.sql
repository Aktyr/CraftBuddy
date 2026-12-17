-- Объём бутылки/упаковки сорта со страницы товара (например, winestyle.ru).
-- До применения миграции загрузчик сам пропускает это поле.
alter table public.beers
  add column if not exists volume_ml integer;
