import { CARD_THEME_ROUTE_SLUGS } from "../shared/cardThemes.js";

export const uiTemplates = Object.freeze([
  {
    id: "corporate-wave",
    name: "Wave",
    paths: ["/corporate-wave", "/corporate-wave.html"],
    redirectFrom: "/corporate-wave",
  },
  {
    id: "midnight-monochrome",
    name: "Midnight",
    paths: ["/midnight-monochrome", "/midnight-monochrome.html", "/digipen"],
    redirectFrom: "/midnight-monochrome",
  },
  {
    id: "soft-neumorphic-ivory",
    name: "Ivory",
    paths: ["/soft-neumorphic-ivory", "/soft-neumorphic-ivory.html"],
    redirectFrom: "/soft-neumorphic-ivory",
  },
  {
    id: "dark-modern",
    name: "Dark",
    paths: ["/dark-modern", "/dark-modern.html"],
    redirectFrom: "/dark-modern",
  },
  {
    id: "driver-theme",
    name: "Driver",
    paths: ["/driver-theme", "/driver-theme.html"],
    redirectFrom: "/driver-theme",
  },
  {
    id: "elegance",
    name: "Elegance",
    paths: ["/elegance", "/elegance.html"],
    redirectFrom: "/elegance",
  },
  {
    id: "scrapboard-buyer",
    name: "Scrapboard",
    paths: ["/scrapboard", "/scrapboard.html"],
    redirectFrom: "/scrapboard",
    siteSlugs: ["scrapboard"],
  },
  {
    id: "luna",
    name: "Luna",
    paths: ["/luna.html"],
  },
]);

const templatesById = new Map(
  uiTemplates.map((template) => [template.id, template]),
);
const templatesByPath = new Map(
  uiTemplates.flatMap((template) => (
    template.paths.map((path) => [path.toLowerCase(), template])
  )),
);
const redirectsByPath = new Map(
  uiTemplates
    .filter((template) => template.redirectFrom)
    .map((template) => [
      template.redirectFrom.toLowerCase(),
      template.paths.find((path) => path.endsWith(".html")),
    ]),
);

export const explicitThemePaths = new Set(redirectsByPath.keys());

export const reservedSitePaths = new Set([
  "admin",
  "digipen",
  "edit-request",
  "shop",
  "superadmin",
  ...CARD_THEME_ROUTE_SLUGS,
  ...uiTemplates.flatMap((template) => [
    template.id,
    ...(template.siteSlugs || []),
    ...template.paths.map((path) => path.replace(/^\/+|\/+$/g, "").toLowerCase()),
  ]),
]);

function normalizePath(pathname) {
  const path = String(pathname || "").replace(/\/+$/, "").toLowerCase();
  return path || "/";
}

export function getUiTemplate(templateId) {
  return templatesById.get(String(templateId || "").toLowerCase()) || null;
}

export function getUiTemplateByPath(pathname) {
  return templatesByPath.get(normalizePath(pathname)) || null;
}

export function getExplicitThemeRedirect(pathname) {
  return redirectsByPath.get(normalizePath(pathname)) || null;
}
