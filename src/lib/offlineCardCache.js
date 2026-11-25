const OFFLINE_CARD_HOSTS = new Set([
  "calling-card.web.app",
  "calling-card-d3.web.app",
  "rgsupply.web.app",
  "remo-contacts.web.app",
  "drivehub.web.app",
]);

function getCacheScope(supabaseUrl) {
  const match = typeof supabaseUrl === "string"
    ? supabaseUrl.match(/https:\/\/([^.]+)\.supabase\.co/)
    : null;
  return match?.[1] || "default";
}

export function getOfflineSiteCacheKeys(siteId, supabaseUrl) {
  const scope = getCacheScope(supabaseUrl);
  return {
    profile: `nfc_card_profile_cache_${scope}_${siteId}`,
    products: `nfc_card_products_cache_${scope}_${siteId}`,
  };
}

export function readOfflineCache(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (cacheError) {
    console.warn("Unable to read cached client data:", cacheError);
    return fallback;
  }
}

export function canUseOfflineCard(profile) {
  return OFFLINE_CARD_HOSTS.has(window.location.hostname)
    && !navigator.onLine
    && Boolean(profile && (profile.phone || profile.phoneLink || profile.email || profile.name));
}

export function cacheOfflineCardImages(profile, products) {
  if (!OFFLINE_CARD_HOSTS.has(window.location.hostname) || !("serviceWorker" in navigator)) return;

  const urls = [
    profile?.profile_image_url,
    ...(Array.isArray(profile?.custom_links)
      ? profile.custom_links
          .filter((item) => item?.type === "payment")
          .map((item) => item.qr_image_url)
      : []),
    ...(Array.isArray(products)
      ? products.flatMap((product) => [
          product.image_url,
          ...(Array.isArray(product.gallery) ? product.gallery : []),
        ])
      : []),
  ]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.split("#pos=")[0]);

  if (urls.length === 0) return;
  navigator.serviceWorker.ready.then((registration) => {
    const worker = navigator.serviceWorker.controller || registration.active;
    worker?.postMessage({ type: "CACHE_OFFLINE_MEDIA", urls });
  }).catch((workerError) => {
    console.warn("Unable to prepare offline images:", workerError);
  });
}
