import assert from "node:assert/strict";
import test from "node:test";
import { canAddShopProduct, MAX_SHOP_PRODUCTS } from "./shopProductLimit.js";

test("shop product additions are allowed below the limit only", () => {
  assert.equal(MAX_SHOP_PRODUCTS, 10);
  assert.equal(canAddShopProduct(0), true);
  assert.equal(canAddShopProduct(9), true);
  assert.equal(canAddShopProduct(10), false);
  assert.equal(canAddShopProduct(11), false);
});

test("invalid product counts cannot allow another product", () => {
  assert.equal(canAddShopProduct(-1), false);
  assert.equal(canAddShopProduct(1.5), false);
  assert.equal(canAddShopProduct(Number.NaN), false);
});
