BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_shop_product_request_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  proposed_products jsonb;
  products_table text;
  has_new_product boolean;
BEGIN
  IF NEW.request_type IS DISTINCT FROM 'products' THEN
    RETURN NEW;
  END IF;

  IF jsonb_typeof(NEW.payload) = 'array' THEN
    proposed_products := NEW.payload;
  ELSIF jsonb_typeof(NEW.payload) = 'object'
    AND jsonb_typeof(NEW.payload->'products') = 'array' THEN
    proposed_products := NEW.payload->'products';
  ELSE
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'The submitted product list is invalid.';
  END IF;

  IF jsonb_array_length(proposed_products) > 10 THEN
    SELECT site.products_table
    INTO products_table
    FROM public.managed_sites AS site
    WHERE site.site_id = NEW.site_id;

    IF NOT FOUND
      OR products_table IS NULL
      OR products_table !~ '^(site_products|calling_card_[a-z0-9_]+_products)$'
      OR to_regclass(format('public.%I', products_table)) IS NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = '23503',
        MESSAGE = 'A valid site product table is required.';
    END IF;

    EXECUTE format(
      'SELECT EXISTS (
         SELECT 1
         FROM jsonb_array_elements($1) AS proposed(value)
         WHERE NOT EXISTS (
           SELECT 1
           FROM public.%I AS current_product
           WHERE current_product.site_id = $2
             AND current_product.id::text = proposed.value->>''id''
         )
       )',
      products_table
    )
    INTO has_new_product
    USING proposed_products, NEW.site_id;

    IF has_new_product THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        MESSAGE = 'A shop can have no more than 10 products. Delete a product before adding another.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_shop_product_request_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_shop_product_request_limit ON public.site_edit_requests;
CREATE TRIGGER enforce_shop_product_request_limit
BEFORE INSERT
ON public.site_edit_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_shop_product_request_limit();
DROP TRIGGER IF EXISTS enforce_shop_product_request_limit_update ON public.site_edit_requests;
CREATE TRIGGER enforce_shop_product_request_limit_update
BEFORE UPDATE OF site_id, request_type, payload
ON public.site_edit_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_shop_product_request_limit();

CREATE OR REPLACE FUNCTION public.enforce_shop_product_draft_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  products_table text;
  existing_count bigint;
  has_new_product boolean;
  proposed_count bigint;
BEGIN
  IF jsonb_typeof(NEW.products) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'The site draft product list must be an array.';
  END IF;

  PERFORM 1
  FROM public.managed_sites AS site
  WHERE site.site_id = NEW.site_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'A valid site product table is required.';
  END IF;

  SELECT site.products_table
  INTO products_table
  FROM public.managed_sites AS site
  WHERE site.site_id = NEW.site_id;

  IF NOT FOUND
    OR products_table IS NULL
    OR products_table !~ '^(site_products|calling_card_[a-z0-9_]+_products)$'
    OR to_regclass(format('public.%I', products_table)) IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'A valid site product table is required.';
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I WHERE site_id = $1', products_table)
  INTO existing_count
  USING NEW.site_id;

  EXECUTE format(
    'SELECT EXISTS (
       SELECT 1
       FROM jsonb_array_elements($1) AS proposed(value)
       WHERE NOT EXISTS (
         SELECT 1
         FROM public.%I AS current_product
         WHERE current_product.site_id = $2
           AND current_product.id::text = proposed.value->>''id''
       )
     )',
    products_table
  )
  INTO has_new_product
  USING NEW.products, NEW.site_id;

  proposed_count := jsonb_array_length(NEW.products);
  IF proposed_count > 10 AND (existing_count <= 10 OR has_new_product) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'A shop can have no more than 10 products. Delete a product before adding another.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_shop_product_draft_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_shop_product_draft_limit ON public.site_content_drafts;
CREATE TRIGGER enforce_shop_product_draft_limit
BEFORE INSERT
ON public.site_content_drafts
FOR EACH ROW
EXECUTE FUNCTION public.enforce_shop_product_draft_limit();
DROP TRIGGER IF EXISTS enforce_shop_product_draft_limit_update ON public.site_content_drafts;
CREATE TRIGGER enforce_shop_product_draft_limit_update
BEFORE UPDATE OF site_id, products
ON public.site_content_drafts
FOR EACH ROW
EXECUTE FUNCTION public.enforce_shop_product_draft_limit();

COMMIT;
