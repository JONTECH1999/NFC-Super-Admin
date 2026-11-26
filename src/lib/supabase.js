import { createClient } from "@supabase/supabase-js";
import { reservedSitePaths } from "./siteTemplates";
import { normalizeSiteTableMapping } from "./siteTableMapping";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const normalizedPath = window.location.pathname.replace(/\/+$/, "");
const pathSegments = normalizedPath.split("/").filter(Boolean);
const adminSiteSlug = pathSegments.length === 2
  && pathSegments[1].toLowerCase() === "admin"
  ? pathSegments[0]
  : null;
const pathSlug = (adminSiteSlug || (pathSegments.length === 1 ? pathSegments[0] : null))
  && /^[a-z0-9][a-z0-9-]{1,39}$/i.test(adminSiteSlug || pathSegments[0])
  && !reservedSitePaths.has((adminSiteSlug || pathSegments[0]).toLowerCase())
  ? (adminSiteSlug || pathSegments[0]).toLowerCase()
  : null;
const pathAliases = {
  aljon: "aljon-contacts",
  remo: "main",
};
const pathSiteId = pathSlug
  ? pathAliases[pathSlug] || (/^d(?:[1-9]|10)$/.test(pathSlug) ? `calling-card-${pathSlug}` : pathSlug)
  : null;
const hostSiteIds = {
  "calling-card.web.app": "aljon-contacts",
  "scrapboard.web.app": "scrapboard",
  "calling-card-d3.web.app": "calling-card-d3",
  "calling-card-d4.web.app": "calling-card-d4",
  "calling-card-d5.web.app": "calling-card-d5",
  "drivehub.web.app": "drivehub",
  "rgsupply.web.app": "rgsupply",
  "remo-contacts.web.app": "main",
  "digital-callingcard01.web.app": "digital-callingcard01",
};
export const hostSiteId = hostSiteIds[window.location.hostname.toLowerCase()] || null;
const requestedSiteId = new URLSearchParams(window.location.search).get("site_id")
  || pathSiteId
  || hostSiteId;
const configuredSiteId = import.meta.env.VITE_SITE_ID
  || (import.meta.env.MODE === "remo" ? "main" : "calling-card-d1");
export let siteId = hostSiteId
  || (requestedSiteId && /^[a-z0-9][a-z0-9-]{1,39}$/.test(requestedSiteId)
    ? requestedSiteId
    : configuredSiteId);
export let profilesTable = "";
export let productsTable = "";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function setResolvedSiteId(resolvedSiteId) {
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(resolvedSiteId)) {
    throw new Error("The dedicated domain returned an invalid site ID.");
  }
  siteId = resolvedSiteId;
  profilesTable = "";
  productsTable = "";
}

function getCachedSiteTableMapping(targetSiteId) {
  let serializedMapping;
  try {
    serializedMapping = globalThis.localStorage?.getItem(`nfc_card_table_mapping_${targetSiteId}`);
  } catch (error) {
    console.warn(`Could not read the cached table mapping for site "${targetSiteId}":`, error);
    return null;
  }
  if (!serializedMapping) return null;

  try {
    return normalizeSiteTableMapping(JSON.parse(serializedMapping), targetSiteId);
  } catch (error) {
    console.warn(`The cached table mapping for site "${targetSiteId}" is invalid:`, error);
    return null;
  }
}

function applySiteTableMapping(mapping) {
  profilesTable = mapping.profileTable;
  productsTable = mapping.productsTable;
  return mapping;
}

export async function resolveSiteDataTables() {
  const targetSiteId = siteId;
  if (!targetSiteId) {
    throw new Error("A site ID is required to resolve the site's data tables.");
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const cachedMapping = getCachedSiteTableMapping(targetSiteId);
    if (!cachedMapping) {
      throw new Error(`No valid cached table mapping is available for site "${targetSiteId}".`);
    }
    return applySiteTableMapping(cachedMapping);
  }

  const { data, error } = await supabase.rpc("get_public_site_table_mapping", {
    target_site_id: targetSiteId,
  });
  if (error) {
    throw new Error(`Could not resolve data tables for site "${targetSiteId}": ${error.message}`);
  }

  const mapping = normalizeSiteTableMapping(data, targetSiteId);
  applySiteTableMapping(mapping);
  try {
    globalThis.localStorage?.setItem(
      `nfc_card_table_mapping_${targetSiteId}`,
      JSON.stringify({
        site_id: targetSiteId,
        profile_table: mapping.profileTable,
        products_table: mapping.productsTable,
      }),
    );
  } catch (cacheError) {
    console.warn(`Could not cache the table mapping for site "${targetSiteId}":`, cacheError);
  }
  return mapping;
}
