BEGIN;

ALTER TABLE public.user_sessions
  ADD COLUMN active_role_id bigint;

UPDATE public.user_sessions AS us
SET active_role_id = (
  SELECT role.role_id
  FROM public.user_roles AS user_role
  JOIN public.roles AS role
    ON role.role_id = user_role.role_id
   AND role.deleted_at IS NULL
  JOIN public.role_permissions AS role_permission
    ON role_permission.role_id = role.role_id
  JOIN public.permissions AS permission
    ON permission.permission_id = role_permission.permission_id
   AND permission.permission_code = 'AUTH.LOGIN'
  WHERE user_role.user_id = us.user_id
  ORDER BY
    CASE role.role_code
      WHEN 'BUYER' THEN 0
      WHEN 'SELLER' THEN 1
      WHEN 'SUPPORT' THEN 2
      WHEN 'ADMIN' THEN 3
      ELSE 4
    END,
    role.role_code
  LIMIT 1
)
WHERE us.active_role_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.user_sessions AS us
    WHERE us.active_role_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS ur
        JOIN public.roles AS role
          ON role.role_id = ur.role_id
         AND role.deleted_at IS NULL
        JOIN public.role_permissions AS rp
          ON rp.role_id = role.role_id
        JOIN public.permissions AS permission
          ON permission.permission_id = rp.permission_id
         AND permission.permission_code = 'AUTH.LOGIN'
        WHERE ur.user_id = us.user_id
          AND ur.role_id = us.active_role_id
      )
  ) THEN
    RAISE EXCEPTION 'Active role backfill validation failed';
  END IF;
END $$;

ALTER TABLE public.user_sessions
  ADD CONSTRAINT user_sessions_active_role_id_fkey
  FOREIGN KEY (active_role_id)
  REFERENCES public.roles (role_id)
  ON DELETE RESTRICT;

COMMIT;
