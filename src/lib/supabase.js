import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const normalizedPath = window.location.pathname.replace(/\/+$/, "");
const pathSegments = normalizedPath.split("/").filter(Boolean);
const adminSiteSlug = pathSegments.length === 2
  && pathSegments[1].toLowerCase() === "admin"
  ? pathSegments[0]
  : null;
const reservedPaths = new Set([
  "admin",
  "digipen",
  "edit-request",
  "shop",
  "soft-neumorphic-ivory",
  "dark-modern",
  "driver-theme",
  "elegance",
  "luna",
  "elegance.html",
  "scrapboard",
  "scrapboard-buyer",
  "scrapboard.html",
  "corporate-wave",
  "midnight-monochrome",
  "superadmin",
]);
const pathSlug = (adminSiteSlug || (pathSegments.length === 1 ? pathSegments[0] : null))
  && /^[a-z0-9][a-z0-9-]{1,39}$/i.test(adminSiteSlug || pathSegments[0])
  && !reservedPaths.has((adminSiteSlug || pathSegments[0]).toLowerCase())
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
const getTableSuffix = (id) => id === "main"
  ? "remo"
  : id === "aljon-contacts"
    ? "aljon_contacts"
    : id.replace(/^calling-card-/, "").replace(/-/g, "_");
export let profilesTable = import.meta.env.VITE_PROFILES_TABLE
  || `calling_card_${getTableSuffix(siteId)}_profiles`;
export let productsTable = import.meta.env.VITE_PRODUCTS_TABLE
  || `calling_card_${getTableSuffix(siteId)}_products`;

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
  profilesTable = import.meta.env.VITE_PROFILES_TABLE
    || `calling_card_${getTableSuffix(siteId)}_profiles`;
  productsTable = import.meta.env.VITE_PRODUCTS_TABLE
    || `calling_card_${getTableSuffix(siteId)}_products`;
}
