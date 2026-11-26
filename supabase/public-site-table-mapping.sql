BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_site_table_mapping(target_site_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  mapped_site public.managed_sites%ROWTYPE;
BEGIN
  SELECT site.*
  INTO mapped_site
  FROM public.managed_sites AS site
  WHERE site.site_id = target_site_id
    AND site.is_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active managed site exists for "%".', target_site_id;
  END IF;

  IF mapped_site.profile_table !~ '^(site_profiles|calling_card_[a-z0-9_]+_profiles)$'
    OR mapped_site.products_table !~ '^(site_products|calling_card_[a-z0-9_]+_products)$' THEN
    RAISE EXCEPTION 'Managed site "%" has invalid table configuration.', target_site_id;
  END IF;

  IF to_regclass(format('public.%I', mapped_site.profile_table)) IS NULL
    OR to_regclass(format('public.%I', mapped_site.products_table)) IS NULL THEN
    RAISE EXCEPTION 'Managed site "%" references a table that does not exist.', target_site_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = mapped_site.profile_table
      AND column_name = 'site_id'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = mapped_site.products_table
      AND column_name = 'site_id'
  ) THEN
    RAISE EXCEPTION 'Managed site "%" data tables must both contain a site_id column.', target_site_id;
  END IF;

  RETURN jsonb_build_object(
    'site_id', mapped_site.site_id,
    'profile_table', mapped_site.profile_table,
    'products_table', mapped_site.products_table
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_site_table_mapping(text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_table_mapping(text)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
