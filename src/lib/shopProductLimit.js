export const MAX_SHOP_PRODUCTS = 10;

export function canAddShopProduct(productCount) {
  return Number.isInteger(productCount) && productCount >= 0 && productCount < MAX_SHOP_PRODUCTS;
}
