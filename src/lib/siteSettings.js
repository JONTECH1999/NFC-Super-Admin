/**
 * Helper to dynamically update browser favicon and tab title
 * across Chrome, Safari, Edge, Firefox, and mobile browsers.
 */

export const DEFAULT_SITE_ICON = "/digiworld-app-circle-512.png";
export const DEFAULT_APP_NAME = "Calling Card";

let manifestUpdateVersion = 0;
let currentAppIcon = "";
let currentAppName = "";
const generatedManifestUrls = new Set();

function setIconLinks(iconUrl) {
  document.querySelectorAll("link[rel*='icon']").forEach((link) => link.remove());
  ["icon", "shortcut icon", "apple-touch-icon"].forEach((rel) => {
    const link = document.createElement("link");
    link.rel = rel;
    link.href = iconUrl;
    if (rel === "icon" || rel === "shortcut icon") link.type = "image/png";
    document.head.appendChild(link);
  });
}

function createCircularIcon(iconUrl) {
  const sourceUrl = new URL(iconUrl.split("#pos=")[0], window.location.href).href;
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Could not prepare the circular app icon."));
        return;
      }

      const diameter = 512 * 0.9;
      const scale = diameter / Math.min(image.naturalWidth, image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.beginPath();
      context.arc(256, 256, diameter / 2, 0, Math.PI * 2);
      context.clip();
      context.drawImage(image, 256 - width / 2, 256 - height / 2, width, height);
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Could not export the circular app icon."));
          return;
        }
        resolve(URL.createObjectURL(blob));
      }, "image/png");
    };
    image.onerror = () => reject(new Error("The selected app icon could not be loaded."));
    image.src = sourceUrl;
  });
}

async function updateAppManifest() {
  const manifestLink = document.querySelector("link[rel='manifest']");
  if (!manifestLink) return;

  if (!manifestLink.dataset.baseHref) {
    manifestLink.dataset.baseHref = manifestLink.href;
  }

  const updateVersion = ++manifestUpdateVersion;
  try {
    const response = await fetch(manifestLink.dataset.baseHref, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Manifest request failed with status ${response.status}.`);
    }

    const manifest = await response.json();
    manifest.name = currentAppName || DEFAULT_APP_NAME;
    manifest.short_name = currentAppName || DEFAULT_APP_NAME;
    const cleanIconUrl = currentAppIcon?.split("#pos=")[0];
    if (cleanIconUrl) {
      manifest.icons = [{
        src: await createCircularIcon(cleanIconUrl),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      }];
    } else {
      manifest.icons = [192, 512].map((size) => ({
        src: `/digiworld-app-circle-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose: "any",
      }));
    }

    if (updateVersion !== manifestUpdateVersion) return;
    if (cleanIconUrl) {
      const iconUrl = manifest.icons[0].src;
      generatedManifestUrls.add(iconUrl);
      setIconLinks(iconUrl);
    } else {
      setIconLinks(DEFAULT_SITE_ICON);
    }

    const manifestBlob = new Blob([JSON.stringify(manifest)], {
      type: "application/manifest+json",
    });
    const manifestUrl = URL.createObjectURL(manifestBlob);
    generatedManifestUrls.add(manifestUrl);
    manifestLink.href = manifestUrl;
  } catch (error) {
    console.error("Unable to update the installed app icon:", error);
  }
}

export function applyFavicon(iconUrl) {
  setIconLinks(DEFAULT_SITE_ICON);
  currentAppIcon = iconUrl || "";
  updateAppManifest();
}

export function applyInstalledAppName(appName) {
  currentAppName = appName?.trim() || "";
  const resolvedAppName = currentAppName || DEFAULT_APP_NAME;
  let appleTitle = document.querySelector("meta[name='apple-mobile-web-app-title']");
  if (!appleTitle) {
    appleTitle = document.createElement("meta");
    appleTitle.name = "apple-mobile-web-app-title";
    document.head.appendChild(appleTitle);
  }
  appleTitle.content = resolvedAppName;
  updateAppManifest();
}

export function applySiteTitle(title, isAdmin = false) {
  if (!title) return;
  document.title = isAdmin ? `${title} — Admin` : title;
}
