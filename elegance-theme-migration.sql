-- Enable the Elegance card template for existing managed sites.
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

COMMIT;
