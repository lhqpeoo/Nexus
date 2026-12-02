BEGIN;

ALTER TABLE public.user_addresses
  ADD COLUMN IF NOT EXISTS ghn_province_id integer,
  ADD COLUMN IF NOT EXISTS ghn_district_id integer,
  ADD COLUMN IF NOT EXISTS ghn_ward_code varchar(32);

COMMIT;
