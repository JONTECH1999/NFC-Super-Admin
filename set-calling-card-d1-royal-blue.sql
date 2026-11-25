BEGIN;

DO $set_theme$
DECLARE
  updated_rows integer;
BEGIN
  UPDATE public.calling_card_d1_profiles
  SET theme_mode = 'blue',
      updated_at = now()
  WHERE site_id = 'calling-card-d1';

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 1 THEN
    RAISE EXCEPTION
      'Expected one Calling Card D1 profile row, updated % rows.',
      updated_rows;
  END IF;
END;
$set_theme$;

COMMIT;
