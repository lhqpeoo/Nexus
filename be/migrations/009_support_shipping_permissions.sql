BEGIN;

INSERT INTO public.permissions (permission_code, permission_name, module_name)
SELECT
  requested.permission_code,
  initcap(regexp_replace(requested.permission_code, '[._-]+', ' ', 'g')),
  upper(split_part(requested.permission_code, '.', 1))
FROM unnest(ARRAY[
  'SHIPPING.VIEW_SHIPMENT',
  'SHIPPING.QUOTE',
  'SHIPPING.CREATE_SHIPMENT',
  'SHIPPING.UPDATE_STATUS',
  'SHIPPING.MANUAL_OVERRIDE',
  'EVENT_LOG.VIEW'
]) AS requested(permission_code)
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT role.role_id, permission.permission_id
FROM public.roles AS role
CROSS JOIN public.permissions AS permission
WHERE upper(role.role_code) = 'SUPPORT'
  AND role.deleted_at IS NULL
  AND permission.permission_code IN (
    'SHIPPING.VIEW_SHIPMENT',
    'SHIPPING.QUOTE',
    'SHIPPING.CREATE_SHIPMENT',
    'SHIPPING.UPDATE_STATUS',
    'SHIPPING.MANUAL_OVERRIDE',
    'EVENT_LOG.VIEW'
  )
ON CONFLICT DO NOTHING;

COMMIT;
