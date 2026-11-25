import React from "react";
import ReactDOM from "react-dom/client";
import { hostSiteId, setResolvedSiteId, siteId, supabase } from "./lib/supabase";

const normalizedPath = window.location.pathname.replace(/\/+$/, "");
const isAdmin = /^\/(?:[^/]+\/)?admin(?:\/|$)/i.test(normalizedPath);
const isSuperAdmin = window.location.hostname === "superadmin-callingcard.web.app"
  || window.location.hostname === "admin-callingcard.web.app"
  || window.location.pathname.replace(/\/+$/, "").startsWith("/superadmin");
const isEditRequest = window.location.pathname.replace(/\/+$/, "").startsWith("/edit-request");
const isDigipen = !isAdmin && (
  window.location.hostname === "digital-callingcard01.web.app"
  || window.location.pathname.replace(/\/+$/, "") === "/digipen"
);
const explicitThemePaths = new Set([
  "/corporate-wave",
  "/midnight-monochrome",
  "/soft-neumorphic-ivory",
  "/dark-modern",
  "/driver-theme",
  "/elegance",
  "/scrapboard",
]);
if (explicitThemePaths.has(normalizedPath.toLowerCase())) {
  window.location.replace(`${normalizedPath}.html`);
}
const hasSiteRoute = Boolean(hostSiteId || import.meta.env.VITE_SITE_ID)
  || siteId === "calling-card-d4"
  || new URLSearchParams(window.location.search).has("site_id")
  || (
    normalizedPath.split("/").filter(Boolean).length === 1
    && !["/digipen", "/edit-request", "/superadmin", ...explicitThemePaths].includes(normalizedPath.toLowerCase())
    && !normalizedPath.toLowerCase().startsWith("/admin")
  );
const isIvory = normalizedPath === "/soft-neumorphic-ivory";
const isD3Host = window.location.hostname === "calling-card-d3.web.app";
const isD5Host = window.location.hostname === "calling-card-d5.web.app";
const isDriveHubHost = window.location.hostname === "drivehub.web.app";

async function renderPublicCard() {
  let hasDedicatedSiteHost = false;
  const hasRequestedSiteId = new URLSearchParams(window.location.search).has("site_id");
  if (
    (normalizedPath === "" || normalizedPath === "/shop")
    && !hasRequestedSiteId
    && !hostSiteId
    && !import.meta.env.VITE_SITE_ID
    && !isDigipen
  ) {
    const { data: hostSiteIdForRoot, error } = await supabase.rpc(
      "get_managed_site_id_for_public_host",
      { target_host: window.location.hostname },
    );
    if (error) {
      throw new Error(`Could not resolve this dedicated domain to a site: ${error.message}`);
    }
    if (hostSiteIdForRoot) {
      setResolvedSiteId(hostSiteIdForRoot);
      hasDedicatedSiteHost = true;
    }
  }
  const App = (await import("./themes/corporate-wave/CorporateWave")).default;
  let CardComponent;
  if (normalizedPath === "/corporate-wave") {
    CardComponent = App;
  } else if (normalizedPath === "/elegance") {
    CardComponent = (await import("./themes/elegance/Elegance")).default;
  } else if (
    normalizedPath === "/midnight-monochrome"
    || normalizedPath === "/digipen"
    || isD5Host
  ) {
    CardComponent = (await import("./themes/midnight/Midnight Monochrome")).default;
  } else if (isD3Host) {
    CardComponent = (await import("./themes/luna/Luna")).default;
  } else if (normalizedPath === "/soft-neumorphic-ivory") {
    CardComponent = (await import("./themes/soft-neumorphic-ivory/i_2_Soft Neumorphic Ivory")).default;
  } else if (normalizedPath === "/dark-modern") {
    CardComponent = (await import("./themes/dark-modern/DarkModern")).default;
  } else if (normalizedPath === "/driver-theme") {
    CardComponent = (await import("./themes/driver-theme/DriverTheme")).default;
  } else if (normalizedPath === "/scrapboard.html") {
    CardComponent = (await import("./themes/scrapboard/Scrapboard")).default;
  } else if (hasSiteRoute || hasDedicatedSiteHost) {
    let design = "";
    const designCacheKey = `nfc_card_ui_template_${siteId}`;
    if (!navigator.onLine) {
      try {
        design = localStorage.getItem(designCacheKey) || "";
      } catch (cacheError) {
        console.warn("Unable to read the cached client card design:", cacheError);
      }
    } else {
      const { data, error } = await supabase.rpc("get_public_site_ui_template", {
        target_site_id: siteId,
      });
      if (error) {
        console.error("Unable to load the client card design:", error);
        try {
          design = localStorage.getItem(designCacheKey) || "";
        } catch (cacheError) {
          console.warn("Unable to read the cached client card design:", cacheError);
        }
      } else {
        design = data || "";
        if (design) {
          try {
            localStorage.setItem(designCacheKey, design);
          } catch (cacheError) {
            console.warn("Unable to cache the client card design:", cacheError);
          }
        }
      }
    }

    if (design === "midnight-monochrome") {
      CardComponent = (await import("./themes/midnight/Midnight Monochrome")).default;
    } else if (design === "soft-neumorphic-ivory") {
      CardComponent = (await import("./themes/soft-neumorphic-ivory/i_2_Soft Neumorphic Ivory")).default;
    } else if (design === "dark-modern") {
      CardComponent = (await import("./themes/dark-modern/DarkModern")).default;
    } else if (design === "driver-theme") {
      CardComponent = (await import("./themes/driver-theme/DriverTheme")).default;
    } else if (design === "elegance") {
      CardComponent = (await import("./themes/elegance/Elegance")).default;
    } else if (design === "scrapboard-buyer") {
      CardComponent = (await import("./themes/scrapboard/Scrapboard")).default;
    } else if (design === "luna") {
      CardComponent = (await import("./themes/luna/Luna")).default;
    } else if (design === "corporate-wave") {
      CardComponent = App;
    } else if (design) {
      console.error(`Unsupported client card design "${design}" for site "${siteId}".`);
    }
  }

  if (!CardComponent && isIvory) {
    CardComponent = (await import("./themes/soft-neumorphic-ivory/i_2_Soft Neumorphic Ivory")).default;
  } else if (!CardComponent && isDriveHubHost) {
    CardComponent = (await import("./themes/driver-theme/DriverTheme")).default;
  } else if (!CardComponent && isDigipen) {
    CardComponent = (await import("./themes/midnight/Midnight Monochrome")).default;
  }
  const FinalCardComponent = CardComponent || App;
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode><FinalCardComponent /></React.StrictMode>,
  );
}

if (isEditRequest) {
  import("./client/ClientEditRequest").then(({ default: ClientEditRequest }) => {
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <ClientEditRequest />
      </React.StrictMode>,
    );
  });
} else if (isSuperAdmin) {
  import("./super-admin/SuperAdmin").then(({ default: SuperAdmin }) => {
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <SuperAdmin />
      </React.StrictMode>,
    );
  });
} else if (isAdmin) {
  const hasRequestedSiteId = new URLSearchParams(window.location.search).has("site_id");
  const shouldResolveAdminHost = normalizedPath.toLowerCase() === "/admin"
    && !hasRequestedSiteId
    && !hostSiteId
    && !import.meta.env.VITE_SITE_ID;

  const renderClientAdmin = async () => {
    if (shouldResolveAdminHost) {
      const { data: resolvedSiteId, error } = await supabase.rpc(
        "get_managed_site_id_for_public_host",
        { target_host: window.location.hostname },
      );
      if (error) {
        throw new Error(`Could not resolve this admin URL to a site: ${error.message}`);
      }
      if (!resolvedSiteId) {
        throw new Error("No managed site is assigned to this host.");
      }
      setResolvedSiteId(resolvedSiteId);
    }

    const { default: ClientAdmin } = await import("./client/ClientAdmin");
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <ClientAdmin />
      </React.StrictMode>,
    );
  };

  renderClientAdmin().catch((error) => {
    console.error("Unable to load the client admin:", error);
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <main role="alert" style={{ maxWidth: 520, margin: "15vh auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1>Site unavailable</h1>
          <p>We could not verify this admin URL’s site assignment. Please use the site-specific admin link or contact the site administrator.</p>
        </main>
      </React.StrictMode>,
    );
  });
} else {
  renderPublicCard().catch((error) => {
    console.error("Unable to load the public client card:", error);
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <main role="alert" style={{ maxWidth: 520, margin: "15vh auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1>Site unavailable</h1>
          <p>We could not load this site’s configuration. Please try again later or contact the site administrator.</p>
        </main>
      </React.StrictMode>,
    );
  });
}

// PWA service worker registration (only for public card, not admin)
if (!isAdmin && !isSuperAdmin && !isEditRequest && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Service worker registration failed:", error);
    });
  });
}
