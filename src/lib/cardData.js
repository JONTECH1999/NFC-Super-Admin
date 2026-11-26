function parseCustomLinks(value, siteId) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
    console.warn(`Custom links for site "${siteId}" were not an array.`);
  } catch (error) {
    console.warn(`Could not parse custom links for site "${siteId}":`, error);
  }
  return [];
}

function getCustomLinks(row, siteId) {
  if (row.custom_links) return parseCustomLinks(row.custom_links, siteId);
  if (!siteId) return [];

  try {
    const cached = globalThis.localStorage?.getItem(`nfc_card_custom_links_${siteId}`);
    return cached ? parseCustomLinks(cached, siteId) : [];
  } catch (error) {
    console.warn(`Could not read cached custom links for site "${siteId}":`, error);
    return [];
  }
}

export function normalizeCardProfile(
  row,
  {
    fallbackProfile,
    siteId = "",
    includeAddress = true,
    includeShowcaseCaption = false,
  },
) {
  if (!row) return fallbackProfile;

  const profile = {
    name: row.name ?? fallbackProfile.name,
    business: row.business ?? fallbackProfile.business,
    role: row.role ?? fallbackProfile.role,
    phone: row.phone ?? fallbackProfile.phone,
    phoneLink: row.phone_link ?? fallbackProfile.phoneLink,
    email: row.email ?? fallbackProfile.email,
    facebook: row.facebook ?? fallbackProfile.facebook,
    youtube: row.youtube || "",
    description: row.description ?? fallbackProfile.description,
    eyebrow: row.eyebrow ?? fallbackProfile.eyebrow,
    profile_image_url: row.profile_image_url || fallbackProfile.profile_image_url,
    site_title: row.site_title || "",
    site_icon_url: row.site_icon_url || "",
    app_name: row.app_name || "",
    theme_mode: row.theme_mode || "dark",
    custom_qr_url: row.custom_qr_url || "",
    custom_links: getCustomLinks(row, siteId),
  };

  if (includeAddress) {
    profile.address = row.address ?? fallbackProfile.address;
    profile.address_link = row.address_link || row.addressLink || "";
  }
  if (includeShowcaseCaption) {
    profile.showcase_caption = row.showcase_caption || "";
  }

  return profile;
}

export function normalizeCardProducts(rows, fallbackProducts = []) {
  if (!rows || rows.length === 0) return fallbackProducts;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    image_url: row.image_url,
    alt: row.alt,
    description: row.description,
    price: row.price,
    gallery: row.gallery,
    is_featured: row.is_featured ?? true,
  }));
}
