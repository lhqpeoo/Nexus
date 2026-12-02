BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.permissions
    WHERE permission_code IS NULL
       OR btrim(permission_code) = ''
  ) THEN
    RAISE EXCEPTION 'Cannot backfill permissions with a missing permission_code';
  END IF;
END $$;

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS permission_name varchar(150),
  ADD COLUMN IF NOT EXISTS module_name varchar(50),
  ADD COLUMN IF NOT EXISTS created_at timestamptz;

-- Existing rows get the migration time, not an inferred creation time.
UPDATE public.permissions
SET
  permission_name = COALESCE(
    NULLIF(btrim(permission_name), ''),
    initcap(regexp_replace(permission_code, '[._-]+', ' ', 'g'))
  ),
  module_name = COALESCE(
    NULLIF(btrim(module_name), ''),
    upper(split_part(permission_code, '.', 1))
  ),
  created_at = COALESCE(created_at, transaction_timestamp())
WHERE permission_name IS NULL
   OR btrim(permission_name) = ''
   OR module_name IS NULL
   OR btrim(module_name) = ''
   OR created_at IS NULL;

DO $$
DECLARE
  valid_column_count integer;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.permissions
    WHERE permission_name IS NULL
       OR btrim(permission_name) = ''
       OR permission_name IS DISTINCT FROM initcap(
         regexp_replace(permission_code, '[._-]+', ' ', 'g')
       )
       OR module_name IS NULL
       OR btrim(module_name) = ''
       OR module_name IS DISTINCT FROM upper(split_part(permission_code, '.', 1))
       OR created_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Permission metadata backfill validation failed';
  END IF;

  ALTER TABLE public.permissions
    ALTER COLUMN permission_name SET NOT NULL,
    ALTER COLUMN created_at SET DEFAULT now(),
    ALTER COLUMN created_at SET NOT NULL,
    ALTER COLUMN description TYPE varchar(500);

  SELECT count(*)
  INTO valid_column_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'permissions'
    AND (
      (
        column_name = 'permission_name'
        AND data_type = 'character varying'
        AND character_maximum_length = 150
        AND is_nullable = 'NO'
        AND column_default IS NULL
      )
      OR (
        column_name = 'module_name'
        AND data_type = 'character varying'
        AND character_maximum_length = 50
        AND is_nullable = 'YES'
      )
      OR (
        column_name = 'created_at'
        AND data_type = 'timestamp with time zone'
        AND is_nullable = 'NO'
        AND column_default IS NOT NULL
      )
      OR (
        column_name = 'description'
        AND data_type = 'character varying'
        AND character_maximum_length = 500
        AND is_nullable = 'YES'
      )
    );

  IF valid_column_count <> 4 THEN
    RAISE EXCEPTION 'Permissions column schema validation failed';
  END IF;
END $$;

COMMIT;
