BEGIN;

CREATE OR REPLACE FUNCTION public.get_managed_site_id_for_public_host(target_host text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT site.site_id
  FROM public.managed_sites AS site
  WHERE lower(split_part(split_part(site.public_url, '://', 2), '/', 1))
      = lower(trim(target_host))
    AND site.public_url ~* '^https://[^/]+/?$'
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_managed_site_id_for_public_host(text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_managed_site_id_for_public_host(text)
  TO anon, authenticated, service_role;

COMMIT;
