BEGIN;

ALTER TABLE public.managed_sites
  DROP CONSTRAINT IF EXISTS managed_sites_ui_template_check;

ALTER TABLE public.managed_sites
  ADD CONSTRAINT managed_sites_ui_template_check
  CHECK (ui_template IN (
    'corporate-wave',
    'midnight-monochrome',
    'soft-neumorphic-ivory',
    'dark-modern',
    'driver-theme',
    'elegance',
    'scrapboard-buyer',
    'luna'
  ));

DO $provision_function$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'public.provision_managed_site(text,text,text,text,uuid,text)'::regprocedure
  )
  INTO function_definition;

  IF function_definition IS NULL THEN
    RAISE EXCEPTION 'The managed-site provisioning function was not found.';
  END IF;

  IF position('luna' IN function_definition) = 0 THEN
    updated_definition := regexp_replace(
      function_definition,
      'target_ui_template NOT IN \([^)]*\)',
      'target_ui_template NOT IN (''corporate-wave'', ''midnight-monochrome'', ''soft-neumorphic-ivory'', ''dark-modern'', ''driver-theme'', ''elegance'', ''scrapboard-buyer'', ''luna'')'
    );
    IF updated_definition = function_definition THEN
      RAISE EXCEPTION 'Could not add Luna to the managed-site provisioning function.';
    END IF;
    EXECUTE updated_definition;
  END IF;
END;
$provision_function$;

COMMIT;
