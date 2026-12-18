-- Синхронизация демо-штрихкодов с корректной контрольной цифрой EAN-13.
-- Выполнить один раз в Supabase SQL Editor после обновления приложения:
-- локальный каталог уже содержит новые коды, и без синхронизации таблица
-- beer_barcodes продолжит отдавать старые коды с неверной контрольной цифрой.
-- Цены/предложения ссылаются на beer_id, поэтому обновление ключа безопасно.

begin;

update public.beer_barcodes set barcode = '4600000000015' where barcode = '4600000000017';
update public.beer_barcodes set barcode = '4600000000022' where barcode = '4600000000024';
update public.beer_barcodes set barcode = '4600000000039' where barcode = '4600000000031';
update public.beer_barcodes set barcode = '4600000000046' where barcode = '4600000000048';
update public.beer_barcodes set barcode = '4600000000053' where barcode = '4600000000055';
update public.beer_barcodes set barcode = '4600000000060' where barcode = '4600000000062';
update public.beer_barcodes set barcode = '4600000000077' where barcode = '4600000000079';
update public.beer_barcodes set barcode = '4600000000084' where barcode = '4600000000086';
update public.beer_barcodes set barcode = '4600000000091' where barcode = '4600000000093';
update public.beer_barcodes set barcode = '4600000000107' where barcode = '4600000000109';
update public.beer_barcodes set barcode = '4600000000114' where barcode = '4600000000116';
update public.beer_barcodes set barcode = '4600000000121' where barcode = '4600000000123';
update public.beer_barcodes set barcode = '4600000000138' where barcode = '4600000000130';
update public.beer_barcodes set barcode = '4600000000145' where barcode = '4600000000147';
update public.beer_barcodes set barcode = '4600000000152' where barcode = '4600000000154';
update public.beer_barcodes set barcode = '4600000000169' where barcode = '4600000000161';
update public.beer_barcodes set barcode = '4600000000176' where barcode = '4600000000178';
update public.beer_barcodes set barcode = '4600000000183' where barcode = '4600000000185';
update public.beer_barcodes set barcode = '4600000000190' where barcode = '4600000000192';
update public.beer_barcodes set barcode = '4600000000206' where barcode = '4600000000208';
update public.beer_barcodes set barcode = '4600000000213' where barcode = '4600000000215';
update public.beer_barcodes set barcode = '4600000000220' where barcode = '4600000000222';
update public.beer_barcodes set barcode = '4600000000237' where barcode = '4600000000239';
update public.beer_barcodes set barcode = '4600000000244' where barcode = '4600000000246';
update public.beer_barcodes set barcode = '4600000000251' where barcode = '4600000000253';

commit;
