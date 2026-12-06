import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import corporateWaveStyles from "./corporate-wave.css?inline";
import responsiveToastStyles from "../../shared/responsive-toast.css?inline";
import CorporateWave from "./CorporateWave";
import { DESIGN_THEME_VALUES } from "../../shared/cardThemes";

const previewStyles = `
  :host {
    display: block;
    width: 100%;
    min-width: 0;
  }

  .corporate-wave-preview-root {
    display: flex;
    width: 100%;
    min-height: 100vh;
    justify-content: center;
    background: var(--body-bg);
    color: var(--screen-text, var(--text-primary));
    font-family: "Montserrat", sans-serif;
  }

  .corporate-wave-preview-root .page,
  .corporate-wave-preview-root .business-card {
    width: 100%;
    max-width: none;
  }

  .page.is-admin-preview a {
    pointer-events: none;
  }

  .page.is-admin-preview .bottom-nav {
    visibility: hidden;
  }

  .page.is-admin-preview.is-preview-visible .bottom-nav {
    visibility: visible;
  }

  .page.is-admin-preview.is-request-visible .bottom-nav {
    visibility: hidden;
  }
`;

function CorporateWavePreview({ previewData }) {
  const hostRef = useRef(null);
  const [shadowRoot, setShadowRoot] = useState(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setShadowRoot(host.shadowRoot || host.attachShadow({ mode: "open" }));
  }, []);

  useLayoutEffect(() => {
    const page = shadowRoot?.querySelector(".page");
    const requestBar = hostRef.current?.parentElement?.nextElementSibling;
    if (!page || !requestBar || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      page.classList.toggle("is-request-visible", entry.isIntersecting);
    });
    observer.observe(requestBar);
    return () => observer.disconnect();
  }, [shadowRoot]);

  const theme = previewData?.profile?.theme_mode || "dark";

  return (
    <>
      <div className="admin-live-card-shadow-host" ref={hostRef} />
      {shadowRoot && createPortal(
        <>
          <style>{corporateWaveStyles}{responsiveToastStyles}{previewStyles}</style>
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Inter:wght@300;400;500;600;700;800;900&family=Manrope:wght@400;500;600;700;800&family=Montserrat:wght@400;500;600;700;800;900&family=Orbitron:wght@400;500;600;700;800;900&family=Outfit:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Roboto:wght@400;500;700;900&family=Space+Grotesk:wght@400;500;600;700&display=swap"
          />
          <link
            rel="stylesheet"
            href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
          />
          <div
            className="corporate-wave-preview-root"
            data-theme={theme}
            data-design-theme={DESIGN_THEME_VALUES.has(theme) ? theme : undefined}
          >
            <CorporateWave previewData={previewData} previewOnly />
          </div>
        </>,
        shadowRoot,
      )}
    </>
  );
}

export default CorporateWavePreview;
