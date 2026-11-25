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
    'scrapboard-buyer'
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

  IF position('scrapboard-buyer' IN function_definition) = 0 THEN
    updated_definition := regexp_replace(
      function_definition,
      'target_ui_template NOT IN \([^)]*\)',
      'target_ui_template NOT IN (''corporate-wave'', ''midnight-monochrome'', ''soft-neumorphic-ivory'', ''dark-modern'', ''driver-theme'', ''elegance'', ''scrapboard-buyer'')'
    );
    IF updated_definition = function_definition THEN
      RAISE EXCEPTION 'Could not add Scrapboard to the managed-site provisioning function.';
    END IF;
    EXECUTE updated_definition;
  END IF;
END;
$provision_function$;

UPDATE public.managed_sites
SET ui_template = 'scrapboard-buyer',
    updated_at = now()
WHERE site_id = 'calling-card-d1';

DO $site_products$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.managed_sites
    WHERE site_id = 'calling-card-d1'
  ) THEN
    RAISE EXCEPTION 'The calling-card-d1 managed site was not found.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.calling_card_d1_products
    WHERE site_id = 'calling-card-d1'
  ) THEN
    INSERT INTO public.calling_card_d1_products (
      site_id, name, description, price, image_url, alt, gallery, is_featured, sort_order
    )
    VALUES
      (
        'calling-card-d1',
        'JBrothers Cellphone Scrap & Storage Rates',
        'Buys damaged cellphone scrap. Storage rates shown in the image: 512GB ₱750, 256GB ₱600, 128GB ₱400, 64GB ₱300, 32GB ₱150, and 16GB ₱80.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/jbrothers-cellphone-scrap-card.webp',
        'JBrothers cellphone scrap and storage buying rates',
        '[]'::jsonb,
        true,
        0
      ),
      (
        'calling-card-d1',
        'Sirang Laptop',
        'Buying damaged laptops, including broken LCD, no display, water damage, and faulty boards.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/sirang-laptop-card.webp',
        'Damaged laptop buying information',
        '[]'::jsonb,
        false,
        1
      ),
      (
        'calling-card-d1',
        'Sirang Cellphone',
        'Buying damaged phones, including broken screens, no display, water damage, and faulty boards.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/sirang-cellphone-card.webp',
        'Damaged cellphone buying information',
        '[]'::jsonb,
        false,
        2
      ),
      (
        'calling-card-d1',
        'Sirang Tablet',
        'Buying damaged tablets, including broken screens, no display, water damage, and faulty boards.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/sirang-tablet-card.webp',
        'Damaged tablet buying information',
        '[]'::jsonb,
        false,
        3
      ),
      (
        'calling-card-d1',
        'PC, Laptop, TV & Server Boards',
        'Buying scrap boards and components from PCs, laptops, TVs, and servers.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/pc-laptop-tv-server-boards-card.webp',
        'PC, laptop, TV, and server board buying information',
        '[]'::jsonb,
        false,
        4
      ),
      (
        'calling-card-d1',
        'Broken Wi-Fi Modem',
        'Buying broken Wi-Fi modems and networking equipment.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/broken-wifi-modem-card.webp',
        'Broken Wi-Fi modem and networking equipment',
        '[]'::jsonb,
        false,
        5
      ),
      (
        'calling-card-d1',
        'Batteries, Drives & Flex Cables',
        'Buying used batteries, storage drives, flex cables, and related scrap components.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/batteries-drives-flex-card.webp',
        'Batteries, drives, and flex cable buying information',
        '[]'::jsonb,
        false,
        6
      ),
      (
        'calling-card-d1',
        'IC Chips & Processors',
        'Buying high-value IC chips and processors.',
        '',
        'https://calling-card-d1.web.app/scrapboard-buyer/high-value-ic-processors-card.webp',
        'IC chips and processor buying information',
        '[]'::jsonb,
        false,
        7
      );
  END IF;
END;
$site_products$;

COMMIT;
