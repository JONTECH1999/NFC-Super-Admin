const PROFILE_TABLE_PATTERN = /^(site_profiles|calling_card_[a-z0-9_]+_profiles)$/;
const PRODUCTS_TABLE_PATTERN = /^(site_products|calling_card_[a-z0-9_]+_products)$/;

export function normalizeSiteTableMapping(mapping, expectedSiteId) {
  if (!mapping || typeof mapping !== "object" || Array.isArray(mapping)) {
    throw new Error("The site table mapping response is invalid.");
  }
  if (mapping.site_id !== expectedSiteId) {
    throw new Error(`The table mapping does not match site "${expectedSiteId}".`);
  }
  if (
    typeof mapping.profile_table !== "string"
    || !PROFILE_TABLE_PATTERN.test(mapping.profile_table)
    || typeof mapping.products_table !== "string"
    || !PRODUCTS_TABLE_PATTERN.test(mapping.products_table)
  ) {
    throw new Error(`The table mapping for site "${expectedSiteId}" is invalid.`);
  }

  return {
    profileTable: mapping.profile_table,
    productsTable: mapping.products_table,
  };
}
