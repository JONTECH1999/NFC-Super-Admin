import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSiteTableMapping } from "./siteTableMapping.js";

test("normalizes both dedicated and shared registry table mappings", () => {
  assert.deepEqual(
    normalizeSiteTableMapping({
      site_id: "calling-card-d3",
      profile_table: "calling_card_d3_profiles",
      products_table: "calling_card_d3_products",
    }, "calling-card-d3"),
    {
      profileTable: "calling_card_d3_profiles",
      productsTable: "calling_card_d3_products",
    },
  );
  assert.deepEqual(
    normalizeSiteTableMapping({
      site_id: "shared-site",
      profile_table: "site_profiles",
      products_table: "site_products",
    }, "shared-site"),
    { profileTable: "site_profiles", productsTable: "site_products" },
  );
});

test("rejects mismatched sites and untrusted table identifiers", () => {
  assert.throws(
    () => normalizeSiteTableMapping({
      site_id: "other-site",
      profile_table: "calling_card_d3_profiles",
      products_table: "calling_card_d3_products",
    }, "calling-card-d3"),
    /does not match site/,
  );
  assert.throws(
    () => normalizeSiteTableMapping({
      site_id: "calling-card-d3",
      profile_table: "public.profiles; DROP TABLE managed_sites",
      products_table: "calling_card_d3_products",
    }, "calling-card-d3"),
    /mapping .* is invalid/,
  );
});
