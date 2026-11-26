-- Convert existing trials to regular sites and remove trial-only database objects.
BEGIN;

DO $jobs$
DECLARE
  existing_job record;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL
    AND to_regprocedure('cron.unschedule(bigint)') IS NOT NULL THEN
    FOR existing_job IN EXECUTE
      'SELECT jobid FROM cron.job WHERE jobname = ANY ($1)'
      USING ARRAY[
        'pause-expired-prospect-trials',
        'prune-prospect-trial-visitors',
        'prune-prospect-trial-usage'
      ]
    LOOP
      EXECUTE 'SELECT cron.unschedule($1)' USING existing_job.jobid;
    END LOOP;
  END IF;
END;
$jobs$;

DO $convert_sites$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'managed_sites'
      AND column_name = 'is_trial'
  ) THEN
    EXECUTE $sql$
      UPDATE public.managed_sites
      SET is_trial = false,
          trial_started_at = NULL,
          trial_ends_at = NULL,
          is_active = true,
          updated_at = now()
      WHERE is_trial
    $sql$;
  END IF;
END;
$convert_sites$;

CREATE OR REPLACE FUNCTION public.can_manage_site(target_site_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.site_admins AS site_admin
    JOIN public.managed_sites AS site
      ON site.site_id = site_admin.site_id
    WHERE site_admin.site_id = target_site_id
      AND site_admin.user_id = (SELECT auth.uid())
      AND site.is_active
      AND site.client_enabled
  ) OR (
    SELECT public.is_super_admin()
  );
$function$;
REVOKE ALL ON FUNCTION public.can_manage_site(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_site(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_managed_sites()
RETURNS TABLE (site_id text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT site.site_id, site.name
  FROM public.site_admins AS site_admin
  JOIN public.managed_sites AS site ON site.site_id = site_admin.site_id
  WHERE (
      site_admin.user_id = (SELECT auth.uid())
      AND site.is_active
      AND site.client_enabled
    )
    OR public.is_super_admin()
  ORDER BY site.name;
$function$;
REVOKE ALL ON FUNCTION public.get_my_managed_sites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_managed_sites() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_managed_site_public(target_site_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT coalesce((
    SELECT site.is_active
    FROM public.managed_sites AS site
    WHERE site.site_id = target_site_id
  ), false);
$function$;
REVOKE ALL ON FUNCTION public.is_managed_site_public(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_managed_site_public(text)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_site_ui_template(target_site_id text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT site.ui_template
  FROM public.managed_sites AS site
  WHERE site.site_id = target_site_id
    AND site.is_active;
$function$;
REVOKE ALL ON FUNCTION public.get_public_site_ui_template(text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_ui_template(text)
  TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_public_site_trial_status(text);
DROP FUNCTION IF EXISTS public.record_public_site_view(text, text);

DROP TABLE IF EXISTS public.site_trial_daily_visitors;
DROP TABLE IF EXISTS public.site_trial_daily_usage;

ALTER TABLE public.managed_sites
  DROP COLUMN IF EXISTS is_trial,
  DROP COLUMN IF EXISTS trial_started_at,
  DROP COLUMN IF EXISTS trial_ends_at;

COMMIT;
