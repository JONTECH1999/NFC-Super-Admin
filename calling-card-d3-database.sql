-- Create dedicated profile and product tables for calling-card-d3.
-- Run after multi-site-super-admin.sql in the shared Supabase project.
BEGIN;

INSERT INTO public.managed_sites (site_id, name, public_url, ui_template)
VALUES (
  'calling-card-d3',
  'Calling Card D3',
  'https://calling-card-d3.web.app',
  'soft-neumorphic-ivory'
)
ON CONFLICT (site_id) DO UPDATE
SET name = EXCLUDED.name,
    public_url = EXCLUDED.public_url,
    ui_template = EXCLUDED.ui_template,
    updated_at = now();

UPDATE public.managed_sites
SET profile_table = 'calling_card_d3_profiles',
    products_table = 'calling_card_d3_products'
WHERE site_id = 'calling-card-d3';

UPDATE public.managed_sites AS target
SET client_email = source.client_email,
    client_user_id = source.client_user_id
FROM public.managed_sites AS source
WHERE target.site_id = 'calling-card-d3'
  AND source.site_id = 'aljon-contacts';

CREATE TABLE IF NOT EXISTS public.calling_card_d3_profiles (
  LIKE public.site_profiles INCLUDING ALL
);

CREATE TABLE IF NOT EXISTS public.calling_card_d3_products (
  LIKE public.site_products INCLUDING ALL
);

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calling_card_d3_profiles_site_id_fkey'
      AND conrelid = 'public.calling_card_d3_profiles'::regclass
  ) THEN
    ALTER TABLE public.calling_card_d3_profiles
      ADD CONSTRAINT calling_card_d3_profiles_site_id_fkey
      FOREIGN KEY (site_id) REFERENCES public.managed_sites(site_id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calling_card_d3_products_site_id_fkey'
      AND conrelid = 'public.calling_card_d3_products'::regclass
  ) THEN
    ALTER TABLE public.calling_card_d3_products
      ADD CONSTRAINT calling_card_d3_products_site_id_fkey
      FOREIGN KEY (site_id) REFERENCES public.managed_sites(site_id) ON DELETE CASCADE;
  END IF;
END;
$constraints$;

CREATE INDEX IF NOT EXISTS calling_card_d3_products_site_sort_idx
  ON public.calling_card_d3_products (site_id, sort_order);

ALTER TABLE public.calling_card_d3_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calling_card_d3_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calling_card_d3_profiles, public.calling_card_d3_products
  FROM anon, authenticated;
GRANT ALL ON public.calling_card_d3_profiles, public.calling_card_d3_products
  TO service_role;
GRANT SELECT ON public.calling_card_d3_profiles, public.calling_card_d3_products
  TO anon, authenticated;

DROP POLICY IF EXISTS "Public can view calling card d3 profiles"
  ON public.calling_card_d3_profiles;
CREATE POLICY "Public can view calling card d3 profiles"
  ON public.calling_card_d3_profiles FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can view calling card d3 products"
  ON public.calling_card_d3_products;
CREATE POLICY "Public can view calling card d3 products"
  ON public.calling_card_d3_products FOR SELECT TO anon, authenticated USING (true);

DO $copy_source$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.calling_card_aljon_contacts_profiles
    WHERE site_id = 'aljon-contacts'
  ) THEN
    RAISE EXCEPTION 'Calling Card source profile is missing; D3 was not seeded.';
  END IF;
END;
$copy_source$;

INSERT INTO public.calling_card_d3_profiles (
  id, site_id, name, business, role, eyebrow, phone, phone_link, email,
  address, address_link, facebook, youtube, description, profile_image_url,
  site_title, site_icon_url, app_name, theme_mode, custom_qr_url, custom_links,
  created_at, updated_at
)
SELECT
  source.id, 'calling-card-d3', source.name, source.business, source.role,
  source.eyebrow, source.phone, source.phone_link, source.email,
  source.address, source.address_link, source.facebook, source.youtube,
  source.description, source.profile_image_url, source.site_title,
  source.site_icon_url, source.app_name, source.theme_mode,
  source.custom_qr_url, source.custom_links, source.created_at, source.updated_at
FROM public.calling_card_aljon_contacts_profiles AS source
WHERE source.site_id = 'aljon-contacts'
ON CONFLICT (site_id) DO UPDATE SET
  name = EXCLUDED.name,
  business = EXCLUDED.business,
  role = EXCLUDED.role,
  eyebrow = EXCLUDED.eyebrow,
  phone = EXCLUDED.phone,
  phone_link = EXCLUDED.phone_link,
  email = EXCLUDED.email,
  address = EXCLUDED.address,
  address_link = EXCLUDED.address_link,
  facebook = EXCLUDED.facebook,
  youtube = EXCLUDED.youtube,
  description = EXCLUDED.description,
  profile_image_url = EXCLUDED.profile_image_url,
  site_title = EXCLUDED.site_title,
  site_icon_url = EXCLUDED.site_icon_url,
  app_name = EXCLUDED.app_name,
  theme_mode = EXCLUDED.theme_mode,
  custom_qr_url = EXCLUDED.custom_qr_url,
  custom_links = EXCLUDED.custom_links,
  updated_at = EXCLUDED.updated_at
WHERE public.calling_card_d3_profiles.name = ''
  AND public.calling_card_d3_profiles.business = ''
  AND public.calling_card_d3_profiles.phone = ''
  AND public.calling_card_d3_profiles.email = ''
  AND COALESCE(public.calling_card_d3_profiles.custom_links, '[]'::jsonb) = '[]'::jsonb;

INSERT INTO public.calling_card_d3_products (
  id, site_id, name, description, price, image_url, alt, gallery,
  is_featured, sort_order, created_at, updated_at
)
SELECT
  source.id, 'calling-card-d3', source.name, source.description, source.price,
  source.image_url, source.alt, source.gallery, source.is_featured,
  source.sort_order, source.created_at, source.updated_at
FROM public.calling_card_aljon_contacts_products AS source
WHERE source.site_id = 'aljon-contacts'
  AND NOT EXISTS (
    SELECT 1 FROM public.calling_card_d3_products
    WHERE site_id = 'calling-card-d3'
  )
ON CONFLICT DO NOTHING;

INSERT INTO public.site_admins (site_id, user_id)
SELECT 'calling-card-d3', user_id
FROM public.site_admins
WHERE site_id = 'aljon-contacts'
ON CONFLICT (site_id, user_id) DO NOTHING;

COMMIT;
