BEGIN;

ALTER TABLE public.site_profiles
  ADD COLUMN IF NOT EXISTS app_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS show_featured_rates boolean NOT NULL DEFAULT true;

DO $profile_tables$
DECLARE
  profile_table text;
BEGIN
  FOR profile_table IN
    SELECT DISTINCT site.profile_table
    FROM public.managed_sites AS site
    WHERE site.profile_table IS NOT NULL
  LOOP
    IF to_regclass(format('public.%I', profile_table)) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS app_name text NOT NULL DEFAULT %L, ADD COLUMN IF NOT EXISTS show_featured_rates boolean NOT NULL DEFAULT true',
        profile_table,
        ''
      );
    END IF;
  END LOOP;
END;
$profile_tables$;

ALTER TABLE public.site_products
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.calling_card_d1_products
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;

DO $product_tables$
DECLARE
  products_table text;
BEGIN
  FOR products_table IN
    SELECT DISTINCT site.products_table
    FROM public.managed_sites AS site
    WHERE site.products_table IS NOT NULL
  LOOP
    IF to_regclass(format('public.%I', products_table)) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false',
        products_table
      );
    END IF;
  END LOOP;
END;
$product_tables$;

ALTER TABLE public.site_edit_requests
  DROP CONSTRAINT IF EXISTS site_edit_requests_fields_check,
  ADD CONSTRAINT site_edit_requests_fields_check CHECK (
    jsonb_typeof(fields) = 'object'
    AND fields <> '{}'::jsonb
    AND fields - ARRAY[
      'name', 'business', 'role', 'phone', 'email', 'address',
      'facebook', 'youtube', 'description', 'eyebrow', 'phone_link',
      'address_link', 'profile_image_url', 'site_title', 'site_icon_url',
      'app_name', 'theme_mode', 'custom_qr_url', 'custom_links', 'show_featured_rates', 'products'
    ] = '{}'::jsonb
  ),
  DROP CONSTRAINT IF EXISTS site_edit_requests_payload_check,
  ADD CONSTRAINT site_edit_requests_payload_check CHECK (
    octet_length(payload::text) <= 524288
    AND CASE
      WHEN request_type = 'profile' THEN
        jsonb_typeof(payload) = 'object'
        AND payload - ARRAY[
          'name', 'business', 'role', 'phone', 'email', 'address',
          'facebook', 'youtube', 'description', 'eyebrow', 'phone_link',
          'address_link', 'profile_image_url', 'site_title', 'site_icon_url',
          'app_name', 'theme_mode', 'custom_qr_url', 'custom_links', 'show_featured_rates'
        ] = '{}'::jsonb
      WHEN request_type = 'products' AND jsonb_typeof(payload) = 'array' THEN
        jsonb_array_length(payload) <= 100
      ELSE false
    END
  );

CREATE OR REPLACE FUNCTION public.publish_site_content_draft(
  target_site_id text,
  actor_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  draft public.site_content_drafts%ROWTYPE;
  profile_table text;
  products_table text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.super_admins AS admin
    WHERE admin.user_id = actor_user_id
  ) THEN
    RAISE EXCEPTION 'Super-admin access is required to publish site content.';
  END IF;

  PERFORM 1
  FROM public.managed_sites AS site
  WHERE site.site_id = target_site_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Site not found.';
  END IF;

  SELECT content_draft.*
  INTO draft
  FROM public.site_content_drafts AS content_draft
  WHERE content_draft.site_id = target_site_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Save a draft before publishing.';
  END IF;

  SELECT site.profile_table, site.products_table
  INTO profile_table, products_table
  FROM public.managed_sites AS site
  WHERE site.site_id = target_site_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Site data tables are not configured for this site.';
  END IF;
  IF to_regclass(format('public.%I', profile_table)) IS NULL
    OR to_regclass(format('public.%I', products_table)) IS NULL THEN
    RAISE EXCEPTION 'The configured profile or product table does not exist.';
  END IF;

  EXECUTE format($query$
    INSERT INTO public.%I AS current_profile (
      site_id, id, name, business, role, eyebrow, phone, phone_link, email,
      address, address_link, facebook, youtube, description, profile_image_url,
      site_title, site_icon_url, app_name, theme_mode, custom_qr_url, custom_links,
      show_featured_rates, updated_at
    )
    VALUES (
      $1,
      coalesce(nullif($2->>'id', '')::uuid, gen_random_uuid()),
      coalesce($2->>'name', ''),
      coalesce($2->>'business', ''),
      coalesce($2->>'role', ''),
      coalesce($2->>'eyebrow', ''),
      coalesce($2->>'phone', ''),
      coalesce($2->>'phone_link', ''),
      coalesce($2->>'email', ''),
      coalesce($2->>'address', ''),
      coalesce($2->>'address_link', ''),
      coalesce($2->>'facebook', ''),
      coalesce($2->>'youtube', ''),
      coalesce($2->>'description', ''),
      coalesce($2->>'profile_image_url', ''),
      coalesce($2->>'site_title', ''),
      coalesce($2->>'site_icon_url', ''),
      coalesce($2->>'app_name', ''),
      coalesce($2->>'theme_mode', 'dark'),
      coalesce($2->>'custom_qr_url', ''),
      coalesce($2->'custom_links', '[]'::jsonb),
      coalesce(($2->>'show_featured_rates')::boolean, true),
      now()
    )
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
      app_name = CASE
        WHEN $2 ? 'app_name' THEN EXCLUDED.app_name
        ELSE current_profile.app_name
      END,
      theme_mode = EXCLUDED.theme_mode,
      custom_qr_url = EXCLUDED.custom_qr_url,
      custom_links = EXCLUDED.custom_links,
      show_featured_rates = CASE
        WHEN $2 ? 'show_featured_rates' THEN EXCLUDED.show_featured_rates
        ELSE current_profile.show_featured_rates
      END,
      updated_at = now()
  $query$, profile_table)
  USING target_site_id, draft.profile;

  EXECUTE format('DELETE FROM public.%I WHERE site_id = $1', products_table)
  USING target_site_id;

  EXECUTE format($query$
    INSERT INTO public.%I (
      id, site_id, name, description, price, image_url, alt, gallery,
      is_featured, is_hidden, sort_order, created_at, updated_at
    )
    SELECT
      coalesce(product.id, gen_random_uuid()),
      $1,
      product.name,
      coalesce(product.description, ''),
      coalesce(product.price, ''),
      coalesce(product.image_url, ''),
      coalesce(product.alt, ''),
      coalesce(product.gallery, '[]'::jsonb),
      coalesce(product.is_featured, true),
      coalesce(product.is_hidden, false),
      coalesce(product.sort_order, item.ord::integer - 1),
      now(),
      now()
    FROM jsonb_array_elements($2) WITH ORDINALITY AS item(value, ord)
    CROSS JOIN LATERAL jsonb_to_record(item.value) AS product(
      id uuid,
      name text,
      description text,
      price text,
      image_url text,
      alt text,
      gallery jsonb,
      is_featured boolean,
      is_hidden boolean,
      sort_order integer
    )
  $query$, products_table)
  USING target_site_id, draft.products;

  UPDATE public.site_content_drafts
  SET published_at = now()
  WHERE site_id = target_site_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.publish_site_content_draft(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_site_content_draft(text, uuid) TO service_role;

COMMIT;
