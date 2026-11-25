-- Permanently remove one managed site and its isolated data tables.
-- Run in the Supabase SQL Editor as the project owner.
BEGIN;

CREATE OR REPLACE FUNCTION public.delete_managed_site(
  target_site_id text,
  target_confirmation text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  profile_table text;
  products_table text;
  client_user_id uuid;
  public_url text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service-role access is required to delete a managed site.';
  END IF;
  IF target_site_id IS NULL
    OR target_site_id !~ '^[a-z0-9][a-z0-9-]{1,39}$'
    OR target_site_id IN (
      'main', 'aljon',
      'aljon-contacts',
      'rgsupply', 'drivehub',
      'admin', 'digipen', 'edit-request', 'shop',
      'soft-neumorphic-ivory', 'superadmin', 'elegance'
    )
    OR target_confirmation IS DISTINCT FROM target_site_id THEN
    RAISE EXCEPTION 'The site ID confirmation does not match.';
  END IF;

  SELECT site.profile_table, site.products_table, site.client_user_id, site.public_url
  INTO profile_table, products_table, client_user_id, public_url
  FROM public.managed_sites AS site
  WHERE site.site_id = target_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Managed site "%" was not found.', target_site_id;
  END IF;
  IF lower(target_site_id) IN ('rgsupply', 'drivehub', 'main', 'aljon-contacts')
    OR public_url ~* '^https://(rgsupply|drivehub)\.web\.app(/|$)'
    OR public_url ~* '^https://remo-contacts\.web\.app(/|$)'
    OR public_url ~* '^https://calling-card\.web\.app/?([?#].*)?$'
    OR public_url ~* '^https://callingcard\.web\.app/remo/?([?#].*)?$' THEN
    RAISE EXCEPTION 'Refusing to delete protected client site "%".', target_site_id;
  END IF;
  IF profile_table !~ '^calling_card_[a-z0-9_]+_profiles$'
    OR products_table !~ '^calling_card_[a-z0-9_]+_products$'
    OR profile_table = products_table THEN
    RAISE EXCEPTION 'Refusing to delete shared or invalid tenant data tables.';
  END IF;
  IF client_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.super_admins AS admin
    WHERE admin.user_id = client_user_id
  ) THEN
    RAISE EXCEPTION 'Refusing to delete a super-admin account.';
  END IF;

  EXECUTE format('DROP TABLE IF EXISTS public.%I', profile_table);
  EXECUTE format('DROP TABLE IF EXISTS public.%I', products_table);
  DELETE FROM public.managed_sites WHERE site_id = target_site_id;

  RETURN client_user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_managed_site(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_managed_site(text, text)
  TO service_role;

COMMIT;
