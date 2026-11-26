import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCardProducts, normalizeCardProfile } from "./cardData.js";

const fallbackProfile = {
  name: "",
  business: "",
  role: "",
  phone: "",
  phoneLink: "",
  email: "",
  address: "",
  facebook: "",
  description: "",
  eyebrow: "",
  profile_image_url: "",
};

test("profile normalization preserves empty values and maps the database phone link", () => {
  const profile = normalizeCardProfile(
    { name: "", phone_link: "tel:123", address: "Office", custom_links: '[{"label":"Shop"}]' },
    { fallbackProfile, siteId: "test-site" },
  );
  assert.equal(profile.name, "");
  assert.equal(profile.phoneLink, "tel:123");
  assert.equal(profile.address, "Office");
  assert.deepEqual(profile.custom_links, [{ label: "Shop" }]);
});

test("profile normalization falls back to cached custom links when the row omits them", () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => '[{"label":"Contact"}]' },
  });

  try {
    const profile = normalizeCardProfile({}, { fallbackProfile, siteId: "test-site" });
    assert.deepEqual(profile.custom_links, [{ label: "Contact" }]);
  } finally {
    if (originalStorage) {
      Object.defineProperty(globalThis, "localStorage", originalStorage);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test("profile normalization preserves theme-specific optional fields", () => {
  const row = { address: "Office", showcase_caption: "Featured", custom_links: [] };
  const profile = normalizeCardProfile(row, {
    fallbackProfile,
    includeAddress: false,
    includeShowcaseCaption: true,
  });
  assert.equal("address" in profile, false);
  assert.equal(profile.showcase_caption, "Featured");
  assert.equal(profile.custom_links.length, 0);
});

test("product normalization retains the existing featured default and empty fallback", () => {
  const fallbackProducts = [{ id: "fallback" }];
  assert.equal(normalizeCardProducts(null, fallbackProducts), fallbackProducts);
  assert.deepEqual(
    normalizeCardProducts([{ id: "one", is_featured: null }]),
    [{
      id: "one",
      name: undefined,
      image_url: undefined,
      alt: undefined,
      description: undefined,
      price: undefined,
      gallery: undefined,
      is_featured: true,
    }],
  );
});
