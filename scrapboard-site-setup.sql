-- Provision a separate Scrapboard site with an independent copy of D1 content.
BEGIN;

CREATE TABLE IF NOT EXISTS public.calling_card_scrapboard_profiles
  (LIKE public.calling_card_d1_profiles INCLUDING ALL);
CREATE TABLE IF NOT EXISTS public.calling_card_scrapboard_products
  (LIKE public.calling_card_d1_products INCLUDING ALL);

INSERT INTO public.managed_sites (
  site_id, name, public_url, profile_table, products_table, ui_template
)
VALUES (
  'scrapboard',
  'Scrapboard',
  'https://scrapboard.web.app',
  'calling_card_scrapboard_profiles',
  'calling_card_scrapboard_products',
  'scrapboard-buyer'
)
ON CONFLICT (site_id) DO UPDATE SET
  public_url = EXCLUDED.public_url,
  profile_table = EXCLUDED.profile_table,
  products_table = EXCLUDED.products_table,
  ui_template = EXCLUDED.ui_template,
  is_active = true,
  updated_at = now();

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calling_card_scrapboard_profiles_site_id_fkey'
      AND conrelid = 'public.calling_card_scrapboard_profiles'::regclass
  ) THEN
    ALTER TABLE public.calling_card_scrapboard_profiles
      ADD CONSTRAINT calling_card_scrapboard_profiles_site_id_fkey
      FOREIGN KEY (site_id) REFERENCES public.managed_sites(site_id)
      ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calling_card_scrapboard_products_site_id_fkey'
      AND conrelid = 'public.calling_card_scrapboard_products'::regclass
  ) THEN
    ALTER TABLE public.calling_card_scrapboard_products
      ADD CONSTRAINT calling_card_scrapboard_products_site_id_fkey
      FOREIGN KEY (site_id) REFERENCES public.managed_sites(site_id)
      ON DELETE CASCADE;
  END IF;
END;
$constraints$;

ALTER TABLE public.calling_card_scrapboard_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calling_card_scrapboard_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calling_card_scrapboard_profiles, public.calling_card_scrapboard_products
  FROM anon, authenticated;
GRANT ALL ON public.calling_card_scrapboard_profiles, public.calling_card_scrapboard_products
  TO service_role;
GRANT SELECT ON public.calling_card_scrapboard_profiles, public.calling_card_scrapboard_products
  TO anon, authenticated;

DROP POLICY IF EXISTS tenant_public_read ON public.calling_card_scrapboard_profiles;
CREATE POLICY tenant_public_read
  ON public.calling_card_scrapboard_profiles
  FOR SELECT TO anon, authenticated
  USING (public.is_managed_site_public(site_id));
DROP POLICY IF EXISTS tenant_public_read ON public.calling_card_scrapboard_products;
CREATE POLICY tenant_public_read
  ON public.calling_card_scrapboard_products
  FOR SELECT TO anon, authenticated
  USING (public.is_managed_site_public(site_id));

DO $seed$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.calling_card_scrapboard_profiles
    WHERE site_id = 'scrapboard'
  ) THEN
    INSERT INTO public.calling_card_scrapboard_profiles
    SELECT * FROM public.calling_card_d1_profiles
    WHERE site_id = 'calling-card-d1';

    UPDATE public.calling_card_scrapboard_profiles
    SET site_id = 'scrapboard'
    WHERE site_id = 'calling-card-d1';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.calling_card_scrapboard_products
    WHERE site_id = 'scrapboard'
  ) THEN
    INSERT INTO public.calling_card_scrapboard_products
    SELECT * FROM public.calling_card_d1_products
    WHERE site_id = 'calling-card-d1';

    UPDATE public.calling_card_scrapboard_products
    SET site_id = 'scrapboard'
    WHERE site_id = 'calling-card-d1';
  END IF;
END;
$seed$;

COMMIT;
