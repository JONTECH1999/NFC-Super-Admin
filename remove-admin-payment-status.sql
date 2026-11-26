-- Remove the Super Admin's manual paid-status tracker.
BEGIN;

DELETE FROM public.super_admin_activity
WHERE action = 'payment_status_changed';

ALTER TABLE public.managed_sites
  DROP COLUMN IF EXISTS payment_status;

COMMIT;
