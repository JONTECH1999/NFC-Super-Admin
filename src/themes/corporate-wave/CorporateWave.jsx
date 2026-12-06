import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getInstallMethod } from "../../lib/installPlatform";
import { profilesTable, productsTable, siteId, supabase, supabaseUrl } from "../../lib/supabase";
import { createVCardNameFields } from "../../lib/vcard";
import { applyFavicon, applyInstalledAppName, applySiteTitle } from "../../lib/siteSettings";
import { getImageFocalInfo } from "../../lib/imageFocalPoint";
import {
  getGoogleReviewUrl,
  getInstagramIOSHref,
  openSocialAppFirst,
  resolveCustomLinkDestination,
} from "../../lib/customLink";
import { copyPaymentNumberToClipboard, downloadPaymentQrImage } from "../../lib/paymentQr";
import { normalizeCardProducts, normalizeCardProfile } from "../../lib/cardData";
import { cacheOfflineCardImages, canUseOfflineCard } from "../../lib/offlineCardCache";
import LinkifiedText from "../../shared/LinkifiedText";
import { getPaymentPlatformFallbackIcon, getPaymentPlatformLogoUrl } from "../../shared/paymentPlatforms";
import { scrapBoardProducts } from "../../shared/scrapBoardProducts";
import {
  CARD_THEME_COLORS,
  CARD_THEME_LABELS,
  DESIGN_THEME_VALUES,
  LIGHT_CARD_THEME_VALUES,
} from "../../shared/cardThemes";

/* ── Fallback data (used until Supabase loads) ── */
const fallbackProfile = {
  name: "",
  business: "",
  role: "",
  phone: "",
  phoneLink: "",
  email: "",
  address: "",
  facebook: "",
  youtube: "",
  description: "",
  eyebrow: "",
  profile_image_url: "",
  theme_mode: "dark",
};

const fallbackProducts = [];

/** Normalise a Supabase profiles row to the shape our UI expects. */
function normalizeProfile(row) {
  return normalizeCardProfile(row, {
    fallbackProfile,
    siteId,
    includeAddress: true,
  });
}

/** Normalise Supabase product rows. */
function normalizeProducts(rows) {
  return normalizeCardProducts(rows, fallbackProducts);
}

function TouchThumbLayer() {
  const [ripples, setRipples] = useState([]);

  useEffect(() => {
    function handlePointerDown(e) {
      const x = e.clientX;
      const y = e.clientY;
      if (typeof x !== "number" || typeof y !== "number") return;

      const newRipple = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        x,
        y,
      };

      setRipples((prev) => [...prev.slice(-4), newRipple]);

      setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== newRipple.id));
      }, 600);
    }

    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, []);

  return (
    <div className="touch-thumb-layer" aria-hidden="true">
      {ripples.map((ripple) => (
        <div
          key={ripple.id}
          className="touch-thumb-ripple"
          style={{ left: ripple.x, top: ripple.y }}
        >
          <span className="touch-thumb-glow" />
          <span className="touch-thumb-core" />
          <span className="touch-thumb-ring" />
          <span className="touch-thumb-ring touch-thumb-ring-2" />
        </div>
      ))}
    </div>
  );
}

function ImageLightbox({
  images,
  activeIndex,
  onClose,
  onNext,
  onPrev,
  onTouchStart,
  onTouchEnd,
}) {
  if (activeIndex === null || !images || !images[activeIndex]) return null;

  return (
    <div
      className="shop-lightbox-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <button
        className="shop-lightbox-close"
        type="button"
        aria-label="Close preview"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <i className="fa-solid fa-xmark" aria-hidden="true" />
      </button>

      {images.length > 1 && (
        <div className="shop-lightbox-counter" onClick={(e) => e.stopPropagation()}>
          <span>{activeIndex + 1} / {images.length}</span>
        </div>
      )}

      {images.length > 1 && (
        <button
          className="shop-lightbox-nav shop-lightbox-prev"
          type="button"
          aria-label="Previous image"
          onClick={onPrev}
        >
          <i className="fa-solid fa-chevron-left" aria-hidden="true" />
        </button>
      )}

      <div
        className="shop-lightbox-content"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          key={images[activeIndex]}
          src={images[activeIndex]}
          alt={`Slide ${activeIndex + 1}`}
        />
      </div>

      {images.length > 1 && (
        <button
          className="shop-lightbox-nav shop-lightbox-next"
          type="button"
          aria-label="Next image"
          onClick={onNext}
        >
          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ProjectDetailModal({ project, profile, onClose, onOpenLightbox, onBrowseProducts, embeddedCard }) {
  if (!project) return null;

  function buildInquiryEmail() {
    const subject = encodeURIComponent(`Project Inquiry: ${project.name}`);
    const body = encodeURIComponent(
      `Hi ${profile.name},\n\nI am interested in your project/service: ${project.name}.\n\nPlease let me know more details, pricing, and availability.\n\nThank you!`
    );
    return `mailto:${profile.email || ""}?subject=${subject}&body=${body}`;
  }

  const galleryImages = Array.isArray(project.gallery) ? project.gallery : [];

  return (
    <div
      className="project-detail-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="project-detail-modal-card">
        <button
          className="project-modal-close"
          type="button"
          aria-label="Close project details"
          onClick={onClose}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>

        {project.image_url && (
          <div
            className="project-modal-hero"
            onClick={() => onOpenLightbox(0)}
            title="Click to view full image"
          >
            <img src={project.image_url} alt={project.alt || project.name} decoding="async" fetchPriority="high" style={{ objectPosition: getImageFocalInfo(project.image_url).objectPosition }} />
            <span className="project-modal-zoom-hint">
              <i className="fa-solid fa-expand" aria-hidden="true" /> Zoom
            </span>
          </div>
        )}

        <div className="project-modal-body">
          <p className="project-modal-eyebrow">{profile.business} • Featured Project</p>
          <h2 id="project-modal-title" className="project-modal-title">{project.name}</h2>

          {project.price && (
            <p className="project-modal-price">{project.price}</p>
          )}

          <div className="project-modal-desc-section">
            <h3>Description</h3>
            <p className="project-modal-desc">
              <LinkifiedText>{project.description || "Contact us to learn more about this project and discuss your requirements."}</LinkifiedText>
            </p>
          </div>

          {galleryImages.length > 0 && (
            <div className="project-modal-gallery-section">
              <h3>More photos ({galleryImages.length})</h3>
              <div className="project-modal-gallery-grid">
                {galleryImages.map((imgUrl, idx) => (
                  <div
                    key={imgUrl || idx}
                    className="project-modal-gallery-thumb"
                    onClick={() => onOpenLightbox(project.image_url ? idx + 1 : idx)}
                    title="Click to view photo"
                  >
                    <img src={imgUrl} alt={`${project.name} photo ${idx + 1}`} loading="lazy" style={{ objectPosition: getImageFocalInfo(imgUrl).objectPosition }} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="project-modal-actions">
            <a
              className="project-modal-order-btn"
              href={buildInquiryEmail()}
            >
              <i className="fa-regular fa-envelope" aria-hidden="true" />
              <span>Inquire / Order</span>
            </a>
            <a
              className="project-modal-shop-btn"
              href={embeddedCard ? "#elegance-products" : `/shop${window.location.search}`}
              onClick={embeddedCard ? (event) => {
                event.preventDefault();
                onBrowseProducts();
              } : undefined}
            >
              <i className="fa-solid fa-store" aria-hidden="true" />
              <span>{embeddedCard ? "Browse all prices" : "Visit Shop"}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductShop({ profile, products: initialProducts, layout }) {
  const [shopProducts, setShopProducts] = useState(initialProducts);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [activeImageIndex, setActiveImageIndex] = useState(null); // index in allImages
  const touchStartX = useRef(null);

  // Compute all viewable images for the selected product (main image + gallery)
  const allImages = selectedProduct
    ? [
        ...(selectedProduct.image_url ? [selectedProduct.image_url] : []),
        ...(Array.isArray(selectedProduct.gallery) ? selectedProduct.gallery : []),
      ]
    : [];

  useEffect(() => {
    let cancelled = false;
    async function loadAllProducts() {
      try {
        const { data } = await supabase
          .from(productsTable)
          .select("*")
          .eq("site_id", siteId)
          .order("sort_order");
        if (!cancelled && data && data.length > 0) setShopProducts(data);
      } catch (err) {
        console.error("Failed to load shop products:", err);
      }
    }
    loadAllProducts();
    return () => { cancelled = true; };
  }, []);

  function buildOrderEmail(productName) {
    const subject = encodeURIComponent('Order Inquiry: ' + productName);
    const body = encodeURIComponent(
      'Hi ' + profile.name + ',\n\n' +
      'I\'m interested in ordering: ' + productName + '\n\n' +
      'Here are my requirements:\n- \n\n' +
      'Please let me know the pricing and availability.\n\n' +
      'Thank you!'
    );
    return 'mailto:' + (profile.email || '') + '?subject=' + subject + '&body=' + body;
  }

  function handleOrderEmailClick(e, productName) {
    e.preventDefault();
    const mailtoUrl = buildOrderEmail(productName);
    window.location.href = mailtoUrl;
  }

  // Synchronize browser history and popstate so phone back button works step-by-step:
  // Step 3 (Image Lightbox) -> Step 2 (Product Details) -> Step 1 (Shop List) -> Main Page
  useEffect(() => {
    function handlePopState() {
      const hash = window.location.hash;
      if (hash.startsWith("#product-")) {
        // We are on a product page, close lightbox if open
        setActiveImageIndex(null);
        const productId = hash.replace("#product-", "");
        const found = shopProducts.find((p) => String(p.id || p.name) === productId);
        if (found) {
          setSelectedProduct(found);
        }
      } else {
        // Back to shop list: close both lightbox and product
        setActiveImageIndex(null);
        setSelectedProduct(null);
      }
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [shopProducts]);

  function openProduct(product) {
    setSelectedProduct(product);
    setActiveImageIndex(null);
    const productKey = encodeURIComponent(String(product.id || product.name));
    window.history.pushState({ view: "product", id: productKey }, "", `#product-${productKey}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openLightbox(index) {
    setActiveImageIndex(index);
    const currentHash = window.location.hash || "#product";
    window.history.pushState({ view: "lightbox" }, "", `${currentHash}-image`);
  }

  function closeLightbox() {
    if (activeImageIndex !== null) {
      if (window.location.hash.endsWith("-image")) {
        window.history.back();
      } else {
        setActiveImageIndex(null);
      }
    }
  }

  function backToProducts() {
    if (window.location.hash) {
      window.history.back();
    } else {
      setSelectedProduct(null);
      setActiveImageIndex(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function nextImage(e) {
    if (e) e.stopPropagation();
    if (allImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev + 1) % allImages.length);
  }

  function prevImage(e) {
    if (e) e.stopPropagation();
    if (allImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev - 1 + allImages.length) % allImages.length);
  }

  // Handle keyboard arrows (Left / Right / Esc)
  useEffect(() => {
    if (activeImageIndex === null) return;
    function handleKeyDown(e) {
      if (e.key === "ArrowRight") nextImage();
      else if (e.key === "ArrowLeft") prevImage();
      else if (e.key === "Escape") setActiveImageIndex(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeImageIndex, allImages.length]);

  // Touch Swipe Handlers for mobile gallery slide
  function handleTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e) {
    if (touchStartX.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 40) {
      if (diff < 0) nextImage(); // Swiped left -> next
      else prevImage();         // Swiped right -> prev
    }
    touchStartX.current = null;
  }

  return (
    <main className={`shop-placeholder${layout === "elegance" ? " elegance-shop" : ""}`}>
      <TouchThumbLayer />
      {selectedProduct && (
        <section className="shop-product-page" aria-labelledby="shop-product-title">
          <button
            className="shop-product-back"
            type="button"
            onClick={backToProducts}
          >
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            <span>Back to products</span>
          </button>

          <article className="shop-product-full">
            <div
              className="shop-product-full-image"
              onClick={() => openLightbox(0)}
              style={{ cursor: "pointer" }}
              title="Click to view full image"
            >
              <img
                src={selectedProduct.image_url}
                alt={selectedProduct.alt || selectedProduct.name}
                style={{ objectPosition: getImageFocalInfo(selectedProduct.image_url).objectPosition }}
              />
            </div>
            <div className="shop-product-full-content">
              <p className="layout-gallery-eyebrow">{profile.business} product</p>
              <h1 id="shop-product-title">{selectedProduct.name}</h1>
              {selectedProduct.price && (
                <p className="shop-product-full-price">{selectedProduct.price}</p>
              )}
              <div className="shop-product-full-description">
                <h2>Description</h2>
                <p>
                  <LinkifiedText>{selectedProduct.description ||
                    "Contact us to learn more about this product and discuss your requirements."}
                  </LinkifiedText>
                </p>
              </div>
              <a
                className="shop-order-btn shop-product-full-order"
                href={buildOrderEmail(selectedProduct.name)}
                onClick={(e) => handleOrderEmailClick(e, selectedProduct.name)}
                aria-label={`Email to order ${selectedProduct.name}`}
              >
                <i className="fa-regular fa-envelope" aria-hidden="true" />
                <span>Email to Order</span>
              </a>
            </div>
          </article>

          {selectedProduct.gallery?.length > 0 && (
            <section className="shop-product-gallery" aria-label="Product gallery">
              <h2>More photos</h2>
              <div className="shop-product-gallery-grid">
                {selectedProduct.gallery.map((url, i) => (
                  <div
                    className="shop-product-gallery-item"
                    key={url || i}
                    onClick={() => {
                      // Main image is index 0 if it exists, so gallery starts at index 1 (or 0 if no main image)
                      const targetIdx = selectedProduct.image_url ? i + 1 : i;
                      openLightbox(targetIdx);
                    }}
                    style={{ cursor: "pointer" }}
                    title="Click to zoom image"
                  >
                    <img
                      src={url}
                        alt={`${selectedProduct.name}, photo ${i + 1}`}
                        loading="lazy"
                        style={{ objectPosition: getImageFocalInfo(url).objectPosition }}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
        </section>
      )}

      {/* Lightbox / Fullscreen Image Viewer Modal with Slide Features */}
      <ImageLightbox
        images={allImages}
        activeIndex={activeImageIndex}
        onClose={closeLightbox}
        onNext={nextImage}
        onPrev={prevImage}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      />

      {!selectedProduct && (
        <>
          <header className="layout-gallery-header">
            <a className="layout-gallery-back" href={`/${window.location.search}`}>
              <i className="fa-solid fa-arrow-left" aria-hidden="true" />
              <span>Back to business card</span>
            </a>
            <p className="layout-gallery-eyebrow">{profile.business} products &amp; services</p>
            <h1>Our Products &amp; Services</h1>
            <p className="layout-gallery-description">
              Tap any product for details or <strong>Email to Order</strong> to
              get in touch.
            </p>
          </header>

          <section className="shop-products-grid" aria-label="Products and services">
            {shopProducts.map((product, idx) => (
              <article className="shop-product-card" key={product.id || idx}>
                <button
                  className="shop-product-open"
                  type="button"
                  onClick={() => openProduct(product)}
                  aria-label={`View details for ${product.name}`}
                >
                  <div className="shop-product-image-wrap">
                    <img
                      src={product.image_url}
                      alt={product.alt || product.name}
                      loading="lazy"
                      style={{ objectPosition: getImageFocalInfo(product.image_url).objectPosition }}
                    />
                  </div>
                  <div className="shop-product-details">
                    <h2>{product.name}</h2>
                    {product.price && <p className="shop-product-price">{product.price}</p>}
                  </div>
                </button>
                <div className="shop-product-buttons">
                  <a
                    className="shop-order-btn"
                    href={buildOrderEmail(product.name)}
                    onClick={(e) => handleOrderEmailClick(e, product.name)}
                    aria-label={`Email to order ${product.name}`}
                  >
                    <i className="fa-regular fa-envelope" aria-hidden="true" />
                    <span>Email to Order</span>
                  </a>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </main>
  );
}

function EleganceFooterIcon({ name }) {
  const shared = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  switch (name) {
    case "home":
      return <svg {...shared} fill="currentColor"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></svg>;
    case "search":
      return <svg {...shared}><circle cx="10.8" cy="10.8" r="7.3" /><path d="m16.2 16.2 4.3 4.3" /></svg>;
    case "message":
      return <svg {...shared}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></svg>;
    case "phone":
      return <svg {...shared}><path d="M21 16.4v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 3.7 2 2 0 0 1 3.1 1.5h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L7 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z" /></svg>;
    case "email":
      return <svg {...shared}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
    case "location":
      return <svg {...shared}><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>;
    default:
      return null;
  }
}

function ActionLink({ action, onPaymentClick, detail }) {
  if (action.payment) {
    return (
      <button
        className={`action social payment-action payment-${action.icon}`}
        data-scroll-reveal
        type="button"
        aria-label={`Show ${action.label} payment QR code`}
        onClick={() => onPaymentClick(action)}
      >
        <span className={`payment-brand-icon payment-brand-${action.icon}`} aria-hidden="true">
          <i className={getPaymentPlatformFallbackIcon(action.icon)} />
          {getPaymentPlatformLogoUrl(action.icon) && (
            <img
              className="payment-platform-logo"
              src={getPaymentPlatformLogoUrl(action.icon)}
              alt=""
              loading="lazy"
              onError={(event) => event.currentTarget.remove()}
            />
          )}
        </span>
        <span>{action.label}</span>
      </button>
    );
  }

  const facebookBrandClass = action.icon?.includes("facebook") ? " social-facebook" : "";
  const messengerBrandClass = action.icon?.includes("facebook-messenger") ? " social-messenger" : "";
  const isTikTok = action.icon?.includes("tiktok");
  const isInstagram = action.icon?.includes("instagram");
  const instagramIOSHref = isInstagram
    ? getInstagramIOSHref(action.href, navigator.userAgent || "", navigator.maxTouchPoints || 0)
    : "";
  const youtubeBrandClass = action.icon?.includes("youtube") ? " social-youtube" : "";
  const phoneBrandClass = action.social && action.icon?.includes("phone") ? " social-phone" : "";
  const iconClass = phoneBrandClass ? "fa-solid fa-phone-volume" : action.icon;
  const displayLabel = youtubeBrandClass && /^youtube(?:\s+\d+)?$/i.test(action.label.trim())
    ? "YouTube"
    : action.label;

  return (
    <a
      className={`action${action.social ? ` social social-${displayLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}${facebookBrandClass}${messengerBrandClass}${youtubeBrandClass}${phoneBrandClass}` : ""}`}
      data-scroll-reveal
      href={instagramIOSHref || action.href}
      aria-label={action.ariaLabel}
      onClick={messengerBrandClass || isTikTok
        ? (event) => openSocialAppFirst(event, action.href)
        : undefined}
      {...(action.external && !instagramIOSHref
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
    >
      <i className={iconClass} aria-hidden="true" />
      <span>{displayLabel}</span>
      {detail && <small>{detail}</small>}
    </a>
  );
}

function getInstallGuide() {
  const userAgent = navigator.userAgent || "";
  const method = getInstallMethod({
    userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    isStandalone: false,
    hasNativePrompt: false,
  });

  if (method === "ios") {
    return {
      device: "ios",
      browser: "iPhone & iPad (Safari)",
      subtitle: "Install in 2 quick taps — no app store needed!",
      steps: [
        {
          num: 1,
          icon: "fa-solid fa-arrow-up-from-bracket",
          title: "Tap the Share button",
          detail: "Look at the bottom toolbar of Safari and tap the Share icon (square with arrow pointing up).",
        },
        {
          num: 2,
          icon: "fa-regular fa-square-plus",
          title: "Select 'Add to Home Screen'",
          detail: "Scroll down the menu slightly and tap 'Add to Home Screen'.",
        },
        {
          num: 3,
          icon: "fa-solid fa-check",
          title: "Tap 'Add' at the top right",
          detail: "Tap Add in the top-right corner. The app icon will appear right on your home screen!",
        },
      ],
    };
  }

  if (method === "android-manual") {
    return {
      device: "android",
      browser: "Android (Chrome / Samsung Internet)",
      subtitle: "Add this card directly to your home screen",
      steps: [
        {
          num: 1,
          icon: "fa-solid fa-ellipsis-vertical",
          title: "Tap the Menu button (⋮)",
          detail: "Tap the 3 dots at the top right (or bottom right in Samsung Internet).",
        },
        {
          num: 2,
          icon: "fa-solid fa-download",
          title: "Tap 'Install app' or 'Add to Home screen'",
          detail: "Select Install app or Add to Home screen from the dropdown menu.",
        },
        {
          num: 3,
          icon: "fa-solid fa-check",
          title: "Tap 'Install' or 'Add'",
          detail: "Confirm to place the card icon right on your phone's home screen alongside your apps.",
        },
      ],
    };
  }

  if (method === "mac-safari") {
    return {
      device: "mac-safari",
      browser: "Mac (Safari)",
      subtitle: "Add to your Mac Dock",
      steps: [
        {
          num: 1,
          icon: "fa-solid fa-window-maximize",
          title: "Open the File menu",
          detail: "Click File in the menu bar at the top of your screen.",
        },
        {
          num: 2,
          icon: "fa-solid fa-plus",
          title: "Choose 'Add to Dock'",
          detail: "Select Add to Dock, then confirm to launch it as a standalone app.",
        },
      ],
    };
  }

  if (/Firefox/i.test(userAgent)) {
    return {
      device: "desktop",
      browser: "Computer (Firefox)",
      subtitle: "Install this card in a supported browser",
      steps: [
        {
          num: 1,
          icon: "fa-brands fa-chrome",
          title: "Open this page in Chrome or Edge",
          detail: "Firefox on computers does not support installing this card as an app.",
        },
        {
          num: 2,
          icon: "fa-solid fa-download",
          title: "Choose Install",
          detail: "In Chrome or Edge, use the install icon in the address bar or the browser menu.",
        },
      ],
    };
  }

  // Detect browser for desktop
  const isEdge = /Edg\//.test(userAgent);

  if (isEdge) {
    return {
      device: "desktop",
      browser: "Computer (Microsoft Edge)",
      subtitle: "Install as a desktop app in 3 clicks",
      steps: [
        {
          num: 1,
          icon: "fa-solid fa-ellipsis",
          title: "Click the Edge menu (⋯) at top-right",
          detail: "Click the three dots (⋯) in the top-right corner of your Edge browser.",
        },
        {
          num: 2,
          icon: "fa-solid fa-mobile-screen",
          title: "Select 'Apps' → 'Install this site as an app'",
          detail: "Hover over 'Apps' in the menu, then click 'Install this site as an app'.",
        },
        {
          num: 3,
          icon: "fa-solid fa-check",
          title: "Click 'Install' to confirm",
          detail: "A dialog will appear — click Install to open the card as a standalone desktop app!",
        },
      ],
    };
  }

  const isChrome = /Chrome\//.test(userAgent) && !isEdge;
  return {
    device: "desktop",
    browser: isChrome ? "Computer (Chrome)" : "Computer",
    subtitle: "Install as a desktop app in 3 clicks",
    steps: [
      {
        num: 1,
        icon: "fa-solid fa-ellipsis-vertical",
        title: "Click Chrome menu (⋮) at top-right",
        detail: "Click the three-dot menu (⋮) in the top-right corner of your Chrome browser.",
      },
      {
        num: 2,
        icon: "fa-solid fa-mobile-screen",
        title: "Click 'Save and share' → 'Install page as app'",
        detail: "Hover over 'Save and share', then click 'Install page as app…' in the submenu.",
      },
      {
        num: 3,
        icon: "fa-solid fa-check",
        title: "Click 'Install' to confirm",
        detail: "A dialog appears with the app name — click Install to add it to your desktop!",
      },
    ],
  };
}

/** Helper to resolve the clickable map URL from profile */
function resolveMapUrl(profile) {
  if (profile.address_link && profile.address_link.trim()) {
    return profile.address_link.trim();
  }
  if (profile.address && /^https?:\/\//i.test(profile.address.trim())) {
    return profile.address.trim();
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(profile.address || "")}`;
}

/** Helper to resolve an icon class for custom social/media links if not specified */
function resolveCustomIcon(icon, label = "", url = "") {
  if (icon && icon.trim()) return icon.trim();
  const text = `${label} ${url}`.toLowerCase();
  if (text.includes("tiktok")) return "fa-brands fa-tiktok";
  if (text.includes("messenger") || text.includes("m.me")) return "fa-brands fa-facebook-messenger";
  if (text.includes("facebook") || text.includes("fb.")) return "fa-brands fa-facebook-f";
  if (text.includes("instagram") || text.includes("ig.")) return "fa-brands fa-instagram";
  if (text.includes("youtube")) return "fa-brands fa-youtube";
  if (text.includes("linkedin")) return "fa-brands fa-linkedin-in";
  if (text.includes("whatsapp") || text.includes("wa.me")) return "fa-brands fa-whatsapp";
  if (text.includes("telegram") || text.includes("t.me")) return "fa-brands fa-telegram";
  if (text.includes("twitter") || text.includes("x.com")) return "fa-brands fa-x-twitter";
  if (text.includes("shopee")) return "fa-solid fa-bag-shopping";
  if (text.includes("lazada")) return "fa-solid fa-cart-shopping";
  if (text.includes("viber")) return "fa-brands fa-viber";
  if (text.includes("github")) return "fa-brands fa-github";
  return "fa-solid fa-globe";
}

/** Build the action buttons array from a profile object. */
function buildActions(profile) {
  const mapUrl = resolveMapUrl(profile);
  const baseActions = [];
  const phone = profile.phoneLink || profile.phone;

  if (phone) {
    baseActions.push({
      label: "Call",
      icon: "fa-solid fa-phone",
      href: `tel:${phone}`,
      ariaLabel: `Call ${profile.name} at ${phone}`,
    });
    baseActions.push({
      label: "Text",
      icon: "fa-regular fa-comment-dots",
      href: `sms:${phone}`,
      ariaLabel: `Text ${profile.name}`,
    });
  }

  if (profile.address || profile.address_link) {
    baseActions.push({
      label: "Location",
      icon: "fa-solid fa-location-dot",
      href: mapUrl,
      ariaLabel: `Find ${profile.business} at ${profile.address}`,
      external: true,
    });
  }

  if (profile.email) {
    baseActions.push({
      label: "Email",
      icon: "fa-regular fa-envelope",
      href: `mailto:${profile.email}`,
      ariaLabel: `Email ${profile.name}`,
    });
  }

  if (profile.facebook && profile.facebook.trim()) {
    baseActions.push({
      label: "Facebook",
      icon: "fa-brands fa-facebook-f",
      href: profile.facebook,
      ariaLabel: `${profile.business} on Facebook`,
      external: true,
      social: true,
    });
  }

  // Optional YouTube action button: only shown when profile.youtube has a valid URL
  if (profile.youtube && profile.youtube.trim()) {
    baseActions.push({
      label: "YouTube",
      icon: "fa-brands fa-youtube",
      href: profile.youtube.trim().startsWith("http") ? profile.youtube.trim() : `https://${profile.youtube.trim()}`,
      ariaLabel: `${profile.business} on YouTube`,
      external: true,
      social: true,
    });
  }

  // Map any custom links (TikTok, another FB page, Instagram, LinkedIn, etc.)
  const customLinksList = Array.isArray(profile.custom_links)
    ? profile.custom_links
        .filter((item) => item && item.type !== "payment" && item.type !== "google_review" && (item.label || item.url))
        .map((item) => {
          const destination = resolveCustomLinkDestination(item);
          return {
            label: item.label || "Link",
            icon: resolveCustomIcon(item.icon, item.label, item.url),
            href: destination.href || "#",
            ariaLabel: `${item.label || "Link"} for ${profile.business}`,
            external: destination.external,
            social: true,
          };
        })
    : [];

  const paymentActions = Array.isArray(profile.custom_links)
    ? profile.custom_links
        .filter((item) => item?.type === "payment" && item.label && item.qr_image_url)
        .map((item) => ({
          id: item.id,
          label: item.label,
          icon: item.icon || "gcash",
          qrImageUrl: item.qr_image_url,
          paymentNumber: item.payment_number || "",
          paymentUrl: item.payment_url || "",
          ariaLabel: `Show ${item.label} payment QR code`,
          payment: true,
        }))
    : [];

  return [...baseActions, ...customLinksList, ...paymentActions];
}

const CACHE_SCOPE = (() => {
  try {
    if (supabaseUrl) {
      const match = supabaseUrl.match(/https:\/\/([^.]+)\.supabase\.co/);
      if (match && match[1]) return match[1];
    }
  } catch (e) {}
  return "default";
})();

const PROFILE_CACHE_KEY = `nfc_card_profile_cache_${CACHE_SCOPE}_${siteId}`;
const PRODUCTS_CACHE_KEY = `nfc_card_products_cache_${CACHE_SCOPE}_${siteId}`;
const USER_THEME_KEY = `nfc_card_user_theme_${CACHE_SCOPE}_${siteId}`;
const USER_THEME_BASE_KEY = `${USER_THEME_KEY}_base`;

function getInitialProfile() {
  try {
    const cached = localStorage.getItem(PROFILE_CACHE_KEY);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {}
  return fallbackProfile;
}

function getInitialProducts() {
  try {
    const cached = localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {}
  return fallbackProducts;
}

function App({
  layout = "corporate",
  embeddedCard = false,
  startupSplash = false,
  previewData = null,
  previewOnly = false,
  routeThemeOverride = null,
} = {}) {
  const isElegance = layout === "elegance";
  const isEmbeddedProfile = embeddedCard;
  /* ── Supabase data ── */
  const hasRequestedSiteId = new URLSearchParams(window.location.search).has("site_id");
  const shouldCheckSiteAvailability = hasRequestedSiteId || siteId !== "main";
  const [profile, setProfile] = useState(() => (
    previewOnly && previewData ? normalizeProfile(previewData.profile) : getInitialProfile()
  ));
  const [allProducts, setAllProducts] = useState(() => (
    previewOnly && previewData ? normalizeProducts(previewData.products) : getInitialProducts()
  ));
  const [dataReady, setDataReady] = useState(previewOnly);
  const [siteAvailability, setSiteAvailability] = useState(() => (
    previewOnly
      ? { checked: true, isAvailable: true }
      : shouldCheckSiteAvailability
      ? null
      : { checked: true, isAvailable: true }
  ));

  const cardProducts = useMemo(() => embeddedCard
    ? scrapBoardProducts.map((product) => ({
        id: product.id,
        name: product.name,
        alt: product.name,
        image_url: product.image,
        gallery: product.gallery,
        description: product.description,
        price: `Walk-in ₱${product.walkIn.toLocaleString("en-PH")} · Pickup ₱${product.pickup.toLocaleString("en-PH")}`,
        is_featured: true,
      }))
    : allProducts, [allProducts, embeddedCard]);
  const featuredProducts = cardProducts.filter((product) => product.is_featured !== false);

  useEffect(() => {
    if (previewOnly || routeThemeOverride) return;
    cacheOfflineCardImages(profile, allProducts);
  }, [profile, allProducts, previewOnly]);

  useEffect(() => {
    if (!embeddedCard || window.parent === window) return;
    const publishProfile = () => {
      window.parent.postMessage({
        type: "elegance:profile-data",
        profile: {
          name: profile.name,
          business: "Coded & Non-Code Scrap Boards",
          role: "Scrap Board Buyer",
          phone: profile.phone,
          phoneLink: profile.phoneLink,
          email: profile.email,
          address: profile.address,
          address_link: profile.address_link,
          facebook: profile.facebook,
          youtube: profile.youtube,
          profile_image_url: profile.profile_image_url,
          custom_links: profile.custom_links,
        },
      }, window.location.origin);
    };
    const handleProfileRequest = (event) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      if (event.data?.type === "instagram:request-profile-data") publishProfile();
    };

    window.addEventListener("message", handleProfileRequest);
    publishProfile();
    return () => window.removeEventListener("message", handleProfileRequest);
  }, [embeddedCard, profile]);

  useEffect(() => {
    if (previewOnly) {
      setProfile(normalizeProfile(previewData?.profile));
      setAllProducts(normalizeProducts(previewData?.products));
      setDataReady(true);
      setSiteAvailability({ checked: true, isAvailable: true });
      return undefined;
    }

    let cancelled = false;

    async function loadData() {
      try {
        if (canUseOfflineCard(profile)) {
          if (shouldCheckSiteAvailability) {
            setSiteAvailability({ checked: true, isAvailable: true, offline: true });
          }
          return;
        }

        if (shouldCheckSiteAvailability) {
          const { data: isAvailable, error: availabilityError } = await supabase.rpc(
            "is_managed_site_public",
            { target_site_id: siteId },
          );
          if (cancelled) return;
          if (availabilityError) {
            if (canUseOfflineCard(profile)) {
              setSiteAvailability({ checked: true, isAvailable: true, offline: true });
              return;
            }
            console.error("Could not verify site availability:", availabilityError);
            setSiteAvailability({ checked: true, checkFailed: true });
            return;
          }
          if (typeof isAvailable !== "boolean") {
            console.error("Could not verify site availability: the status response was invalid.");
            setSiteAvailability({ checked: true, checkFailed: true });
            return;
          }
          setSiteAvailability({
            checked: true,
            isAvailable,
          });
          if (!isAvailable) return;
        }

        const [profileRes, productsRes] = await Promise.all([
          supabase.from(profilesTable).select("*").eq("site_id", siteId).single(),
          supabase.from(productsTable).select("*").eq("site_id", siteId).order("sort_order"),
        ]);

        if (cancelled) return;

        if (profileRes.data) {
          const norm = normalizeProfile(profileRes.data);
          setProfile(norm);
          try {
            localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(norm));
          } catch (e) {}
          if (norm.site_title) {
            try {
              localStorage.setItem("nfc_card_site_title", norm.site_title);
            } catch (e) {}
          }
          if (norm.site_icon_url) {
            try {
              localStorage.setItem("nfc_card_site_icon", norm.site_icon_url);
            } catch (e) {}
          }
          if (Array.isArray(norm.custom_links)) {
            try {
              localStorage.setItem(`nfc_card_custom_links_${siteId}`, JSON.stringify(norm.custom_links));
            } catch (e) {}
          }
        }
        if (productsRes.data) {
          const normProds = normalizeProducts(productsRes.data);
          setAllProducts(normProds);
          try {
            localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(normProds));
          } catch (e) {}
        }
      } catch (err) {
        console.error("Failed to load data from Supabase:", err);
      } finally {
        if (!cancelled) setDataReady(true);
      }
    }

    loadData();
    return () => { cancelled = true; };
  }, [previewData, previewOnly]);

  /* ── Dynamic browser tab title & favicon ── */
  useEffect(() => {
    if (previewOnly) return;
    if (profile.site_title) {
      applySiteTitle(profile.site_title, false);
    }
    if (profile.site_icon_url) {
      applyFavicon(profile.site_icon_url);
    }
    applyInstalledAppName(profile.site_title || profile.app_name);
  }, [profile.site_title, profile.site_icon_url, profile.app_name, previewOnly]);

  const actions = buildActions(profile);
  const quickContactActions = actions.filter((action) =>
    !action.social && ["Call", "Text", "Location", "Email"].includes(action.label)
  );
  const callAction = quickContactActions.find((action) => action.label === "Call");
  const otherQuickContactActions = quickContactActions.filter((action) => action.label !== "Call");
  const footerPhone = profile.phoneLink || profile.phone;
  const footerMessageAction = actions.find((action) =>
    !action.payment &&
    action.href &&
    action.href !== "#" &&
    /text|sms|message|whatsapp|messenger|telegram|viber/i.test(action.label)
  ) || (footerPhone ? {
    label: "Text",
    href: `sms:${footerPhone}`,
  } : null);

  const [introPhase, setIntroPhase] = useState(() => (
    previewOnly || isEmbeddedProfile ? "done" : "loading"
  ));
  const [profileImageLoadedUrl, setProfileImageLoadedUrl] = useState("");
  const [failedProfileImageUrl, setFailedProfileImageUrl] = useState("");
  const profileImageReady =
    !profile.profile_image_url ||
    profileImageLoadedUrl === profile.profile_image_url ||
    failedProfileImageUrl === profile.profile_image_url;
  const [tapRipple, setTapRipple] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [activePayment, setActivePayment] = useState(null);
  const [eleganceSearchOpen, setEleganceSearchOpen] = useState(false);
  const [eleganceSearchQuery, setEleganceSearchQuery] = useState("");
  const normalizedEleganceSearchQuery = eleganceSearchQuery.trim().toLowerCase();
  const eleganceSearchResults = cardProducts.filter((product) =>
    `${product.name || ""} ${product.description || ""} ${product.price || ""}`
      .toLowerCase()
      .includes(normalizedEleganceSearchQuery)
  );
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);
  // Active theme follows the saved profile theme, with a paired light/dark toggle.
  const baseTheme = routeThemeOverride || profile.theme_mode || "dark";
  const [themeOverride, setThemeOverride] = useState(() => {
    if (previewOnly || routeThemeOverride) return null;
    try {
      const stored = localStorage.getItem(USER_THEME_KEY);
      const storedBase = localStorage.getItem(USER_THEME_BASE_KEY);
      if (stored && storedBase === baseTheme) {
        return stored;
      }
    } catch (e) {}
    return null;
  });

  const activeTheme = routeThemeOverride || themeOverride || baseTheme;
  const isLightMode = LIGHT_CARD_THEME_VALUES.has(activeTheme);

  // Keep the visitor's theme toggle only while it belongs to the current default theme.
  useEffect(() => {
    if (previewOnly || routeThemeOverride) return;
    try {
      const storedBase = localStorage.getItem(USER_THEME_BASE_KEY);
      if (storedBase && storedBase !== baseTheme) {
        localStorage.removeItem(USER_THEME_KEY);
        localStorage.removeItem(USER_THEME_BASE_KEY);
        setThemeOverride(null);
      }
    } catch (e) {}
  }, [baseTheme, routeThemeOverride, previewOnly]);

  const toastTimer = useRef(null);
  const rippleTimer = useRef(null);
  const actionHintTimer = useRef(null);
  const actionHintsStopped = useRef(false);
  const pageRef = useRef(null);
  const qrButton = useRef(null);
  const closeButton = useRef(null);
  const eleganceSearchInput = useRef(null);
  const installButton = useRef(null);
  const installCloseButton = useRef(null);
  const installHelpWasOpen = useRef(false);

  /* ── Project Details Modal & Lightbox State (Main Card) ── */
  const [selectedProject, setSelectedProject] = useState(null);
  const [activeProjectImageIndex, setActiveProjectImageIndex] = useState(null);
  const projectTouchStartX = useRef(null);

  const projectImages = selectedProject
    ? [
        ...(selectedProject.image_url ? [selectedProject.image_url] : []),
        ...(Array.isArray(selectedProject.gallery) ? selectedProject.gallery : []),
      ]
    : [];

  // Synchronize browser history and popstate on Main Card:
  // Step 2 (Project Image Lightbox) -> Step 1 (Project Details Modal) -> Main Card
  useEffect(() => {
    function handleMainPopState() {
      const hash = window.location.hash;
      if (hash.startsWith("#project-")) {
        // Project modal open, lightbox closed
        setActiveProjectImageIndex(null);
        const projectId = hash.replace("#project-", "");
        const found = cardProducts.find((p) => String(p.id || p.name) === projectId);
        if (found) {
          setSelectedProject(found);
        }
      } else {
        // Back to main card: close both lightbox and project modal
        setActiveProjectImageIndex(null);
        setSelectedProject(null);
      }
    }

    window.addEventListener("popstate", handleMainPopState);
    return () => window.removeEventListener("popstate", handleMainPopState);
  }, [cardProducts]);

  function openProjectModal(product) {
    setSelectedProject(product);
    setActiveProjectImageIndex(null);
    const projectKey = encodeURIComponent(String(product.id || product.name));
    window.history.pushState({ view: "project", id: projectKey }, "", `#project-${projectKey}`);
  }

  function browseEmbeddedProducts() {
    if (!embeddedCard) return;
    window.parent.postMessage(
      { type: "elegance:show-products" },
      window.location.origin,
    );
  }

  function closeProjectModal() {
    if (selectedProject) {
      if (window.location.hash) {
        window.history.back();
      } else {
        setSelectedProject(null);
        setActiveProjectImageIndex(null);
      }
    }
  }

  function openProjectLightbox(index) {
    setActiveProjectImageIndex(index);
    const currentHash = window.location.hash || "#project";
    window.history.pushState({ view: "project-lightbox" }, "", `${currentHash}-image`);
  }

  function closeProjectLightbox() {
    if (activeProjectImageIndex !== null) {
      if (window.location.hash.endsWith("-image")) {
        window.history.back();
      } else {
        setActiveProjectImageIndex(null);
      }
    }
  }

  function nextProjectImage(e) {
    if (e) e.stopPropagation();
    if (projectImages.length <= 1) return;
    setActiveProjectImageIndex((prev) => (prev + 1) % projectImages.length);
  }

  function prevProjectImage(e) {
    if (e) e.stopPropagation();
    if (projectImages.length <= 1) return;
    setActiveProjectImageIndex((prev) => (prev - 1 + projectImages.length) % projectImages.length);
  }

  function handleProjectTouchStart(e) {
    projectTouchStartX.current = e.touches[0].clientX;
  }

  function handleProjectTouchEnd(e) {
    if (projectTouchStartX.current === null) return;
    const diff = e.changedTouches[0].clientX - projectTouchStartX.current;
    if (Math.abs(diff) > 40) {
      if (diff < 0) nextProjectImage();
      else prevProjectImage();
    }
    projectTouchStartX.current = null;
  }

  useEffect(() => {
    if (activeProjectImageIndex === null) return;
    function handleKeyDown(e) {
      if (e.key === "ArrowRight") nextProjectImage();
      else if (e.key === "ArrowLeft") prevProjectImage();
      else if (e.key === "Escape") setActiveProjectImageIndex(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeProjectImageIndex, projectImages.length]);

  useEffect(() => {
    if (!selectedProject || activeProjectImageIndex !== null) return;
    function handleKeyDown(e) {
      if (e.key === "Escape") setSelectedProject(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedProject, activeProjectImageIndex]);

  useLayoutEffect(() => {
    if (previewOnly) return;
    window.history.scrollRestoration = "manual";
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [previewOnly]);

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!previewOnly || !page || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      page.classList.toggle("is-preview-visible", entry.isIntersecting);
    });
    observer.observe(page);
    return () => observer.disconnect();
  }, [previewOnly]);

  useEffect(() => {
    if (previewOnly) return;
    document.documentElement.setAttribute("data-theme", activeTheme);
    if (DESIGN_THEME_VALUES.has(baseTheme)) {
      document.documentElement.setAttribute("data-design-theme", baseTheme);
    } else {
      document.documentElement.removeAttribute("data-design-theme");
    }
    if (document.body) {
      document.body.setAttribute("data-theme", activeTheme);
      if (DESIGN_THEME_VALUES.has(baseTheme)) {
        document.body.setAttribute("data-design-theme", baseTheme);
      } else {
        document.body.removeAttribute("data-design-theme");
      }
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", CARD_THEME_COLORS[activeTheme] || "#000000");
    }
  }, [activeTheme, baseTheme, routeThemeOverride, previewOnly]);

  function toggleTheme() {
    if (routeThemeOverride) return;
    let nextTheme;
    if (DESIGN_THEME_VALUES.has(baseTheme)) {
      const pairedTheme = LIGHT_CARD_THEME_VALUES.has(baseTheme) ? "dark" : "white";
      nextTheme = activeTheme === baseTheme ? pairedTheme : baseTheme;
    } else if (baseTheme === "light") {
      // Warm Beige is light mode; dark mode is Pitch Black
      nextTheme = activeTheme === "light" ? "dark" : "light";
    } else if (baseTheme === "white" || baseTheme === "lavender") {
      // Pure White and Soft Lavender are light modes; dark mode is Pitch Black
      nextTheme = activeTheme === baseTheme ? "dark" : baseTheme;
    } else {
      // Green (emerald), Blue (blue), Red (red), Pitch Black (dark):
      // Dark mode is the base theme; Light mode is Pure White
      nextTheme = activeTheme === "white" ? baseTheme : "white";
    }
    setThemeOverride(nextTheme);
    try {
      localStorage.setItem(USER_THEME_KEY, nextTheme);
      localStorage.setItem(USER_THEME_BASE_KEY, baseTheme);
    } catch (e) {}
  }

  useEffect(() => {
    if (pageRef.current) pageRef.current.inert = introPhase !== "done";
  }, [introPhase]);

  useEffect(() => {
    if (!startupSplash || introPhase !== "done" || window.parent === window) return;
    window.parent.postMessage(
      { type: "elegance:intro-complete" },
      window.location.origin,
    );
  }, [introPhase, startupSplash]);

  useEffect(() => {
    if (previewOnly) return undefined;
    const pendingInstall = sessionStorage.getItem("pwa-install-pending") === "1";

    function tryAutoInstall(prompt) {
      if (!pendingInstall || !prompt) return;
      sessionStorage.removeItem("pwa-install-pending");
      // Slight delay so the page is fully rendered before showing the dialog
      setTimeout(() => {
        prompt.prompt().then(({ outcome }) => {
          window.deferredInstallPrompt = null;
          setInstallPrompt(null);
          if (outcome === "accepted") {
            showToast(`${profile.business} was added to your apps!`);
          }
        }).catch(() => {
          setInstallHelpOpen(true);
        });
      }, 300);
    }

    // Check if early event was already captured in index.html
    if (window.deferredInstallPrompt) {
      setInstallPrompt(window.deferredInstallPrompt);
      tryAutoInstall(window.deferredInstallPrompt);
    }

    function handleInstallAvailable(event) {
      event.preventDefault();
      window.deferredInstallPrompt = event;
      setInstallPrompt(event);
      tryAutoInstall(event);
    }

    function handleAppInstalled() {
      window.deferredInstallPrompt = null;
      window.__pwaInstalled = true;
      setInstallPrompt(null);
      setInstallHelpOpen(false);
      showToast(`${profile.business} was added to your apps.`);
    }

    function handleAppInstallReady() {
      if (window.deferredInstallPrompt) {
        setInstallPrompt(window.deferredInstallPrompt);
        tryAutoInstall(window.deferredInstallPrompt);
      }
    }

    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("app-install-ready", handleAppInstallReady);

    // If we reloaded specifically for install and Chrome still hasn't fired
    // beforeinstallprompt within 3 s, show the guide modal as a fallback.
    let pendingFallbackTimer;
    if (pendingInstall) {
      pendingFallbackTimer = setTimeout(() => {
        if (sessionStorage.getItem("pwa-install-pending") === "1") {
          sessionStorage.removeItem("pwa-install-pending");
          setInstallHelpOpen(true);
        }
      }, 3000);
    }

    return () => {
      clearTimeout(pendingFallbackTimer);
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("app-install-ready", handleAppInstallReady);
    };
  }, [profile.business, previewOnly]);

  useEffect(() => {
    // Keep the intro visible until its profile image is ready as well as the data.
    if (previewOnly) return undefined;
    if (!dataReady || !profileImageReady) return undefined;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const revealDelay = reducedMotion ? 80 : 1050;
    const exitDelay = reducedMotion ? 0 : 550;
    const revealTimer = window.setTimeout(
      () => setIntroPhase("exiting"),
      revealDelay,
    );
    const finishTimer = window.setTimeout(
      () => setIntroPhase("done"),
      revealDelay + exitDelay,
    );

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(finishTimer);
      window.clearTimeout(toastTimer.current);
      window.clearTimeout(rippleTimer.current);
    };
  }, [dataReady, profile.profile_image_url, profileImageReady, previewOnly]);

  useLayoutEffect(() => {
    if (introPhase !== "done" || !dataReady) return undefined;

    const page = pageRef.current;
    if (
      !page
      || typeof IntersectionObserver === "undefined"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const revealTargets = Array.from(page.querySelectorAll("[data-scroll-reveal]"));
    if (revealTargets.length === 0) return undefined;

    page.classList.add("scroll-reveal-active");
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-revealed");
        currentObserver.unobserve(entry.target);
      });
    }, {
      threshold: 0.08,
      rootMargin: "0px 0px -36px 0px",
    });

    revealTargets.forEach((element, index) => {
      element.style.setProperty("--scroll-reveal-delay", `${(index % 5) * 65}ms`);
      observer.observe(element);
    });

    return () => {
      observer.disconnect();
      page.classList.remove("scroll-reveal-active");
      revealTargets.forEach((element) => {
        element.classList.remove("is-revealed");
        element.style.removeProperty("--scroll-reveal-delay");
      });
    };
  }, [dataReady, introPhase]);

  useEffect(() => {
    const stopActionHints = () => {
      actionHintsStopped.current = true;
      window.clearTimeout(actionHintTimer.current);
      pageRef.current?.querySelectorAll(".is-action-hint-active").forEach((element) => {
        element.classList.remove("is-action-hint-active");
      });
    };
    const interactionEvents = ["pointerdown", "touchstart", "keydown", "wheel", "click"];

    interactionEvents.forEach((eventName) => {
      window.addEventListener(eventName, stopActionHints, { capture: true, passive: true });
    });

    return () => {
      interactionEvents.forEach((eventName) => {
        window.removeEventListener(eventName, stopActionHints, { capture: true });
      });
    };
  }, []);

  useEffect(() => {
    if (introPhase !== "done" || actionHintsStopped.current) return undefined;

    const card = pageRef.current?.querySelector(".business-card");
    if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const prioritySelectors = [
      ".profile-quick-actions .action",
      ".save-contact-button",
      ".profile-utility-button",
      ".social-section .social-grid .action",
      ".payment-section .social-grid .action",
      ".contact-strip a[href]",
    ];
    const priorityTargets = prioritySelectors.flatMap((selector) => Array.from(card.querySelectorAll(selector)));
    const allTargets = Array.from(card.querySelectorAll('a[href], button:not([disabled]), [role="button"]'));
    const targets = [...new Set([...priorityTargets, ...allTargets])].filter((element) => {
      const style = window.getComputedStyle(element);
      return (
        element.getClientRects().length > 0
        && style.visibility !== "hidden"
        && !element.closest('[aria-hidden="true"], [hidden], [inert]')
      );
    });

    if (targets.length === 0) return undefined;

    let activeTarget = null;
    let index = 0;
    const pulseNextTarget = () => {
      if (actionHintsStopped.current) return;
      activeTarget?.classList.remove("is-action-hint-active");
      activeTarget = targets[index];
      activeTarget.classList.add("is-action-hint-active");
      index = (index + 1) % targets.length;
      actionHintTimer.current = window.setTimeout(pulseNextTarget, 950);
    };

    pulseNextTarget();
    return () => {
      window.clearTimeout(actionHintTimer.current);
      activeTarget?.classList.remove("is-action-hint-active");
    };
  }, [introPhase]);

  useEffect(() => {
    if (qrOpen) closeButton.current?.focus();
  }, [qrOpen]);

  useEffect(() => {
    if (installHelpOpen) {
      installHelpWasOpen.current = true;
      installCloseButton.current?.focus();
    } else if (installHelpWasOpen.current) {
      installHelpWasOpen.current = false;
      installButton.current?.focus();
    }
  }, [installHelpOpen]);

  const installGuide = getInstallGuide();

  function showToast(message) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  }

  async function copyActivePaymentNumber() {
    const paymentNumber = activePayment?.paymentNumber?.trim();
    if (!paymentNumber) return;

    try {
      await copyPaymentNumberToClipboard(paymentNumber);
      showToast("Payment number copied.");
    } catch (error) {
      console.error("Could not copy the payment number:", error);
      showToast("Could not copy the payment number.");
    }
  }

  async function downloadActivePaymentQr() {
    if (!activePayment?.qrImageUrl) return;

    try {
      await downloadPaymentQrImage(activePayment.qrImageUrl, activePayment.label);
      showToast("Payment QR downloaded.");
    } catch (error) {
      console.error("Could not download the payment QR image:", error);
      showToast("Could not download the QR image. Please try again.");
    }
  }

  function closeQR() {
    setQrOpen(false);
    window.requestAnimationFrame(() => qrButton.current?.focus());
  }

  function closeInstallHelp() {
    setInstallHelpOpen(false);
  }

  function animateCardTap(event) {
    if (
      event.target instanceof Element &&
      event.target.closest("a, button")
    ) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const ripple = {
      id: Date.now(),
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    };
    setTapRipple(ripple);
    window.clearTimeout(rippleTimer.current);
    rippleTimer.current = window.setTimeout(() => setTapRipple(null), 850);
  }

  async function shareCard() {
    const shareData = {
      title: `${profile.name} | ${profile.business}`,
      text: `Connect with ${profile.name}, ${profile.role} at ${profile.business}.`,
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(window.location.href);
        showToast("Business card link copied.");
      } else {
        const input = document.createElement("textarea");
        input.value = window.location.href;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand("copy");
        input.remove();
        if (!copied) throw new Error("The browser did not copy the link.");
        showToast("Business card link copied.");
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Unable to share business card:", error);
        showToast(
          "Unable to share the link. Please copy it from your browser address bar.",
        );
      }
    }
  }

  async function downloadContact() {
    const escapeVCardValue = (value) =>
      String(value || "")
        .replace(/\\/g, "\\\\")
        .replace(/\r?\n/g, "\\n")
        .replace(/([,;])/g, "\\$1");
    const foldVCardLine = (line) => {
      let folded = "";
      let lineLength = 0;
      for (const character of line) {
        const codePoint = character.codePointAt(0);
        const characterLength = codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
        if (lineLength + characterLength > 75) {
          folded += "\r\n ";
          lineLength = 1;
        }
        folded += character;
        lineLength += characterLength;
      }
      return folded;
    };

    let photoField = "";
    if (profile.profile_image_url) {
      let objectUrl = "";
      try {
        const response = await fetch(profile.profile_image_url);
        if (!response.ok) throw new Error("The profile image could not be downloaded.");
        const imageBlob = await response.blob();
        if (!imageBlob.type.startsWith("image/")) {
          throw new Error("The profile image URL did not return an image.");
        }

        objectUrl = URL.createObjectURL(imageBlob);
        const image = new Image();
        image.src = objectUrl;
        await image.decode();

        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The profile image could not be processed.");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        const jpegBlob = await new Promise((resolve, reject) => {
          canvas.toBlob(
            (blob) => blob ? resolve(blob) : reject(new Error("The profile image could not be encoded.")),
            "image/jpeg",
            0.82,
          );
        });
        const bytes = new Uint8Array(await jpegBlob.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        photoField = `PHOTO;ENCODING=b;TYPE=JPEG:${btoa(binary)}`;
      } catch (error) {
        console.error("Unable to embed profile photo in contact file:", error);
        showToast("Could not add the profile photo to the contact file. Please try again.", "error");
        return;
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    }

    const phone = profile.phone || profile.phoneLink;
    const fields = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      ...createVCardNameFields(profile.name || profile.business),
      profile.business && `ORG:${escapeVCardValue(profile.business)}`,
      profile.role && `TITLE:${escapeVCardValue(profile.role)}`,
      phone && `TEL;TYPE=CELL:${escapeVCardValue(phone)}`,
      profile.email && `EMAIL:${escapeVCardValue(profile.email)}`,
      profile.address && `ADR;TYPE=WORK:;;${escapeVCardValue(profile.address)};;;;`,
      photoField,
      `URL:${escapeVCardValue(window.location.href)}`,
      "END:VCARD",
    ].filter(Boolean);
    const blob = new Blob([fields.map(foldVCardLine).join("\r\n")], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const filename = (profile.name || profile.business || "business-contact")
      .trim()
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_|_$/g, "");
    link.href = url;
    link.download = `${filename || "business-contact"}.vcf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(photoField ? "Contact with profile photo downloaded." : "Contact downloaded.");
  }

  async function installCard() {
    const prompt = installPrompt || window.deferredInstallPrompt;
    const method = getInstallMethod({
      userAgent: navigator.userAgent || "",
      maxTouchPoints: navigator.maxTouchPoints || 0,
      isStandalone:
        window.matchMedia("(display-mode: standalone)").matches ||
        navigator.standalone === true ||
        window.__pwaInstalled === true,
      hasNativePrompt: Boolean(prompt),
    });

    if (method === "installed") {
      showToast(`${profile.business} is already open as an app.`);
      return;
    }

    if (method === "prompt" && prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        window.deferredInstallPrompt = null;
        setInstallPrompt(null);
        if (outcome === "accepted") {
          window.__pwaInstalled = true;
          showToast(`${profile.business} was added to your apps!`);
        }
      } catch (err) {
        console.error("Install prompt failed:", err);
        setInstallHelpOpen(true);
      }
      return;
    }

    // Without a native prompt, the browser requires a manual install guide.
    sessionStorage.removeItem("pwa-install-pending");
    setInstallHelpOpen(true);
  }

  useEffect(() => {
    if (!qrOpen && !installHelpOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        if (installHelpOpen) closeInstallHelp();
        else if (activePayment) setActivePayment(null);
        else closeQR();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [qrOpen, installHelpOpen, activePayment]);

  useEffect(() => {
    if (!isElegance || !eleganceSearchOpen) return undefined;
    eleganceSearchInput.current?.focus();
    function handleKeyDown(event) {
      if (event.key === "Escape") setEleganceSearchOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isElegance, eleganceSearchOpen]);

  useEffect(() => {
    if (!isElegance) return undefined;
    document.documentElement.classList.add("elegance-theme");
    document.body.classList.add("elegance-theme");
    return () => {
      document.documentElement.classList.remove("elegance-theme");
      document.body.classList.remove("elegance-theme");
    };
  }, [isElegance]);

  if (shouldCheckSiteAvailability && siteAvailability?.checkFailed) {
    return (
      <main className="site-access-page" role="alert">
        <section className="site-access-card">
          <p>SITE STATUS</p>
          <h1>Site temporarily unavailable</h1>
          <p>We couldn’t verify access right now. Please try again in a moment.</p>
          <a href="https://calling-card.web.app/">Contact us</a>
        </section>
      </main>
    );
  }

  if (shouldCheckSiteAvailability && siteAvailability?.isAvailable === false) {
    return (
      <main className="site-access-page">
        <section className="site-access-card">
          <p>WEBSITE UNAVAILABLE</p>
          <h1>This site is temporarily unavailable</h1>
          <p>Please contact us if you need more information.</p>
          <a href="https://calling-card.web.app/" target="_blank" rel="noreferrer">Contact us</a>
        </section>
      </main>
    );
  }

  if (window.location.pathname.replace(/\/+$/, "") === "/shop") {
    return <ProductShop profile={profile} products={allProducts} layout={layout} />;
  }

  const googleReviewUrl = getGoogleReviewUrl(profile.custom_links);

  return (
    <>
      {introPhase !== "done" && (
        <div
          className={`intro-screen${introPhase === "exiting" ? " is-exiting" : ""}`}
          role="status"
          aria-live="polite"
          aria-label="Preparing your introduction"
        >
          <div className="intro-content">
            <div className="intro-card">
              <span className="intro-card-glow" aria-hidden="true" />
              <div className="intro-emblem">
                <span className="intro-orbit intro-orbit-one" />
                <span className="intro-orbit intro-orbit-two" />
                <span className="intro-emblem-core">
                  {profile.profile_image_url &&
                  failedProfileImageUrl !== profile.profile_image_url ? (
                    <img
                      src={profile.profile_image_url}
                      alt=""
                      style={{ objectPosition: getImageFocalInfo(profile.profile_image_url).objectPosition }}
                      onLoad={() =>
                        setProfileImageLoadedUrl(profile.profile_image_url)
                      }
                      onError={() =>
                        setFailedProfileImageUrl(profile.profile_image_url)
                      }
                    />
                  ) : (
                    <i className="fa-solid fa-user-tie" aria-hidden="true" />
                  )}
                </span>
                <span className="intro-contact-icon intro-contact-phone" aria-hidden="true">
                  <i className="fa-solid fa-phone" />
                </span>
                <span className="intro-contact-icon intro-contact-message" aria-hidden="true">
                  <i className="fa-solid fa-comment-dots" />
                </span>
                <span className="intro-contact-icon intro-contact-email" aria-hidden="true">
                  <i className="fa-solid fa-envelope" />
                </span>
                <span className="intro-contact-icon intro-contact-location" aria-hidden="true">
                  <i className="fa-solid fa-location-dot" />
                </span>
              </div>
              <div className="intro-copy">
                <span className="intro-business">
                  <i className="fa-solid fa-id-card" aria-hidden="true" />
                  {profile.business}
                </span>
                {profile.eyebrow && <p className="intro-eyebrow">{profile.eyebrow}</p>}
                <h1 className="intro-brand">{profile.name}</h1>
                {profile.role && <p className="intro-role">{profile.role}</p>}
              </div>
              <div
                className={`intro-loader${dataReady && profileImageReady ? " is-ready" : ""}`}
                role="presentation"
              >
                <span />
              </div>
              <p className="intro-caption">
                <span className="intro-loading-dot" aria-hidden="true" />
                Preparing your introduction
              </p>
              <span className="intro-card-shine" aria-hidden="true" />
            </div>
          </div>
        </div>
      )}

      <main
        ref={pageRef}
        className={`${isElegance ? `elegance-page${embeddedCard ? " is-embedded" : ""}` : "page"}${previewOnly ? " is-admin-preview" : ""}`}
        aria-hidden={introPhase !== "done"}
        onClickCapture={previewOnly ? (event) => {
          event.preventDefault();
          event.stopPropagation();
        } : undefined}
        onAuxClickCapture={previewOnly ? (event) => {
          event.preventDefault();
          event.stopPropagation();
        } : undefined}
      >
        {isElegance ? (
          <>
            <aside className="elegance-promo" aria-label="Create a business card">
              <span>Want a Smart NFC Business Card like this?</span>
              <a href="https://calling-card.web.app/" target="_blank" rel="noopener noreferrer">
                Click here
                <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
              </a>
            </aside>
            <article
              className={`elegance-phone${introPhase === "loading" ? " is-loading" : " is-entering"}${tapRipple ? " is-tapped" : ""}`}
              aria-labelledby="elegance-person-name"
              onClick={animateCardTap}
            >
              {tapRipple && (
                <>
                  <span className="card-light-sweep" aria-hidden="true" />
                  <span
                    className="card-ripple"
                    style={{ left: tapRipple.x, top: tapRipple.y }}
                    aria-hidden="true"
                  />
                </>
              )}
              <div className="elegance-notch" aria-hidden="true">
                <span />
                <i />
              </div>
              <div className="elegance-screen">
                <header className="elegance-hero" id="elegance-top">
                  {profile.profile_image_url && failedProfileImageUrl !== profile.profile_image_url ? (
                    <img
                      className="elegance-hero-photo"
                      src={profile.profile_image_url}
                      alt={`Portrait of ${profile.name}`}
                      style={{ objectPosition: getImageFocalInfo(profile.profile_image_url).objectPosition }}
                      onLoad={() => setProfileImageLoadedUrl(profile.profile_image_url)}
                      onError={() => setFailedProfileImageUrl(profile.profile_image_url)}
                    />
                  ) : (
                    <div className="elegance-hero-placeholder" aria-hidden="true">
                      <i className="fa-solid fa-user" />
                    </div>
                  )}
                  <div className="elegance-wave" aria-hidden="true">
                    <svg viewBox="0 0 500 120" preserveAspectRatio="none">
                      <path d="M 0,35 C 150,110 350,-20 500,45 L 500,120 L 0,120 Z" fill="#d31832" />
                      <path d="M 0,55 C 160,125 340,5 500,62 L 500,120 L 0,120 Z" fill="#ffffff" />
                    </svg>
                  </div>
                  <button
                    className="elegance-install-button"
                    ref={installButton}
                    type="button"
                    onClick={installCard}
                    aria-label="Install this card"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <rect x="5.5" y="2.5" width="13" height="19" rx="2" />
                      <path d="M9 5.5h6M10 18.5h4" />
                    </svg>
                    <span>INSTALL</span>
                  </button>
                </header>

                <div className="elegance-content">
                  <section className="elegance-identity" aria-label="Business owner profile">
                    <span className="elegance-dashed-accent" aria-hidden="true" />
                    {(embeddedCard || profile.eyebrow) && (
                      <p className="elegance-eyebrow">
                        {embeddedCard ? "YOUR SCRAP BOARD BUYER" : profile.eyebrow}
                      </p>
                    )}
                    <h1 id="elegance-person-name">{profile.name || "Business card"}</h1>
                    {(embeddedCard || profile.role) && (
                      <p className="elegance-role">
                        {embeddedCard ? "Scrap Board Buyer" : profile.role}
                      </p>
                    )}
                    {(embeddedCard || profile.business) && (
                      <p className="elegance-business">
                        {embeddedCard ? "Coded & Non-Code Scrap Boards" : profile.business}
                      </p>
                    )}
                  </section>

                  {(profile.phone || profile.email || profile.address || profile.address_link) && (
                    <section className="elegance-section elegance-contact-section" aria-labelledby="elegance-contact-heading">
                      <h2 id="elegance-contact-heading">Contact details</h2>
                      {profile.phone && (
                        <a href={`tel:${profile.phoneLink || profile.phone}`}>
                          <svg className="elegance-contact-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M7.2 3.8 4.7 5.2c-.8.5-1.1 1.4-.8 2.3 1.8 5.1 5.8 9.1 10.9 10.9.9.3 1.8 0 2.3-.8l1.4-2.5-4-2-1.4 1.4a13.6 13.6 0 0 1-5.5-5.5L9 7.6l-1.8-3.8Z" />
                          </svg>
                          <span><small>Call</small>{profile.phone}</span>
                          <svg className="elegance-contact-external" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M9 2h5v5M14 2 7 9M12 9v4H3V4h4" />
                          </svg>
                        </a>
                      )}
                      {profile.email && (
                        <a href={`mailto:${profile.email}`}>
                          <svg className="elegance-contact-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
                            <path d="m5 7 7 5.5L19 7" />
                          </svg>
                          <span><small>Email</small>{profile.email}</span>
                          <svg className="elegance-contact-external" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M9 2h5v5M14 2 7 9M12 9v4H3V4h4" />
                          </svg>
                        </a>
                      )}
                      {(profile.address || profile.address_link) && (
                        <a href={resolveMapUrl(profile)} target="_blank" rel="noopener noreferrer">
                          <svg className="elegance-contact-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M19 10.2c0 5-7 10.3-7 10.3S5 15.2 5 10.2a7 7 0 1 1 14 0Z" />
                            <circle cx="12" cy="10" r="2.3" />
                          </svg>
                          <span><small>Location</small>{profile.address || "View location"}</span>
                          <svg className="elegance-contact-external" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M9 2h5v5M14 2 7 9M12 9v4H3V4h4" />
                          </svg>
                        </a>
                      )}
                    </section>
                  )}

                  {embeddedCard ? (
                    <p className="elegance-description">
                      We buy coded and non-code scrap boards. Walk-ins and pickup are available.
                      Prices are guides; final grade and offer are confirmed after inspection.
                    </p>
                  ) : profile.description ? (
                    <p className="elegance-description">
                      <LinkifiedText>{profile.description}</LinkifiedText>
                    </p>
                  ) : null}

                  {!embeddedCard && actions.some((action) => !action.social && !action.payment) && (
                    <section className="elegance-actions" aria-label="Direct contact links">
                      {actions
                        .filter((action) => !action.social && !action.payment)
                        .map((action) => {
                          const detail = action.label === "Call" || action.label === "Text"
                            ? profile.phone || profile.phoneLink
                            : action.label === "Email"
                              ? profile.email
                              : profile.address || "Open map";
                          return (
                            <div className="elegance-action-row" key={`${action.label}-${action.href}`}>
                              <ActionLink action={action} detail={detail} />
                            </div>
                          );
                        })}
                    </section>
                  )}

                  <nav className="elegance-utility-actions" aria-label="Card tools">
                    <button type="button" onClick={downloadContact} aria-label={`Save ${profile.business} contact`}>
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                        <path d="M15 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 3 17.5V19" />
                        <circle cx="9" cy="7" r="3.5" />
                        <path d="M19 8v6M16 11h6" />
                      </svg>
                      <span>Save contact</span>
                    </button>
                    <button
                      ref={qrButton}
                      type="button"
                      onClick={() => setQrOpen(true)}
                      aria-label="Show QR code for this business card"
                    >
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                        <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" />
                        <path d="M14 14h3v3h-3zM19 14h2M19 18v3M14 20h3M17 17h2v2" />
                      </svg>
                      <span>QR code</span>
                    </button>
                    <button type="button" onClick={shareCard} aria-label="Share this business card">
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                        <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5" />
                        <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
                      </svg>
                      <span>Share</span>
                    </button>
                  </nav>

                  {actions.some((action) => action.social && !action.payment && action.href && action.href !== "#") && (
                    <section className="elegance-section elegance-social-section" aria-labelledby="elegance-social-heading">
                      <h2 id="elegance-social-heading">Connect online</h2>
                      <nav className="elegance-social-links" aria-label="Social media links">
                        {actions
                          .filter((action) => action.social && !action.payment && action.href && action.href !== "#")
                          .map((action) => <ActionLink action={action} key={`${action.label}-${action.href}`} />)}
                      </nav>
                    </section>
                  )}

                  {actions.some((action) => action.payment) && (
                    <section className="elegance-section elegance-payments-section" aria-labelledby="elegance-payments-heading">
                      <h2 id="elegance-payments-heading">Payment options</h2>
                      <nav className="elegance-payment-links" aria-label="Payment QR codes">
                        {actions.filter((action) => action.payment).map((action) => (
                          <ActionLink
                            action={action}
                            key={action.id || `${action.icon}-${action.label}`}
                            onPaymentClick={setActivePayment}
                          />
                        ))}
                      </nav>
                    </section>
                  )}

                  {!isEmbeddedProfile && featuredProducts.length > 0 && (
                    <section className="elegance-section elegance-products" aria-labelledby="elegance-products-heading">
                      <div className="elegance-section-heading">
                        <div>
                          <p>A selection of our work</p>
                          <h2 id="elegance-products-heading">{embeddedCard ? "Scrap board prices" : "Featured services"}</h2>
                        </div>
                        <a
                          href={embeddedCard ? "#elegance-products" : `/shop${window.location.search}`}
                          aria-label={embeddedCard ? "Browse all scrap board prices" : "Browse all products and services"}
                          onClick={embeddedCard ? (event) => {
                            event.preventDefault();
                            browseEmbeddedProducts();
                          } : undefined}
                        >
                          <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                        </a>
                      </div>
                      <div className="elegance-product-list">
                        {featuredProducts.map((product) => (
                          <button
                            className="elegance-product-card"
                            key={product.id || product.name}
                            type="button"
                            onClick={() => openProjectModal(product)}
                          >
                            {product.image_url && (
                              <img
                                src={product.image_url}
                                alt={product.alt || product.name}
                                loading="lazy"
                                style={{ objectPosition: getImageFocalInfo(product.image_url).objectPosition }}
                              />
                            )}
                            <span>
                              <strong>{product.name}</strong>
                              {product.price && <small>{product.price}</small>}
                            </span>
                            <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  {!isEmbeddedProfile && (
                    <a className="elegance-shop-link" href={`/shop${window.location.search}`}>
                      Browse all products and services
                      <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
                <footer className="elegance-bottom-nav" aria-label="Quick navigation and contact">
                <button
                  type="button"
                  aria-label="Home"
                  title="Home"
                  onClick={() => document.querySelector(".elegance-screen")?.scrollTo({ top: 0, behavior: "smooth" })}
                >
                  <EleganceFooterIcon name="home" />
                </button>
                <button
                  type="button"
                  aria-label="Search products and services"
                  title="Search"
                  onClick={() => setEleganceSearchOpen(true)}
                >
                  <EleganceFooterIcon name="search" />
                </button>
                {footerMessageAction && (
                  <a
                    href={footerMessageAction.href}
                      aria-label={footerMessageAction.label === "Text" ? "Send a text message" : `Message via ${footerMessageAction.label}`}
                      title={footerMessageAction.label}
                      {...(footerMessageAction.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    >
                      <EleganceFooterIcon name="message" />
                    </a>
                  )}
                  {footerPhone && (
                    <a href={`tel:${footerPhone}`} aria-label={`Call ${profile.name || profile.business}`} title="Call">
                      <EleganceFooterIcon name="phone" />
                    </a>
                  )}
                  {profile.email && (
                    <a href={`mailto:${profile.email}`} aria-label={`Email ${profile.name || profile.business}`} title="Email">
                      <EleganceFooterIcon name="email" />
                    </a>
                  )}
                  {(profile.address || profile.address_link) && (
                    <a href={resolveMapUrl(profile)} target="_blank" rel="noopener noreferrer" aria-label="Open location" title="Location">
                      <EleganceFooterIcon name="location" />
                    </a>
                  )}
                  <a
                    className="elegance-bottom-profile"
                    href="#elegance-person-name"
                    aria-label={`View ${profile.name || profile.business || "profile"}`}
                    title="Profile"
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById("elegance-person-name")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    {profile.profile_image_url && failedProfileImageUrl !== profile.profile_image_url ? (
                      <img src={profile.profile_image_url} alt="" />
                    ) : (
                      <span>{(profile.name || profile.business || "P").trim().slice(0, 1).toUpperCase()}</span>
                    )}
                  </a>
                </footer>
              <div className="elegance-home-indicator" aria-hidden="true"><span /></div>
            </article>
            {eleganceSearchOpen && (
              <div
                className="elegance-search-backdrop"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setEleganceSearchOpen(false);
                }}
              >
                <section
                  className="elegance-search-panel"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="elegance-search-title"
                >
                  <header className="elegance-search-header">
                    <h2 id="elegance-search-title">Search products &amp; services</h2>
                    <button
                      type="button"
                      aria-label="Close search"
                      onClick={() => setEleganceSearchOpen(false)}
                    >
                      <i className="fa-solid fa-xmark" aria-hidden="true" />
                    </button>
                  </header>
                  <label className="elegance-search-field">
                    <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
                    <input
                      ref={eleganceSearchInput}
                      type="search"
                      value={eleganceSearchQuery}
                      onChange={(event) => setEleganceSearchQuery(event.target.value)}
                      placeholder="Search by name, details, or price"
                      aria-label="Search products and services"
                    />
                    {eleganceSearchQuery && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setEleganceSearchQuery("")}
                      >
                        <i className="fa-solid fa-xmark" aria-hidden="true" />
                      </button>
                    )}
                  </label>
                  <p className="elegance-search-count">
                    {eleganceSearchResults.length} {eleganceSearchResults.length === 1 ? "result" : "results"}
                  </p>
                  <div className="elegance-search-results">
                    {eleganceSearchResults.length ? eleganceSearchResults.map((product) => (
                      <button
                        className="elegance-search-result"
                        key={product.id || product.name}
                        type="button"
                        onClick={() => {
                          setEleganceSearchOpen(false);
                          openProjectModal(product);
                        }}
                      >
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt=""
                            loading="lazy"
                            style={{ objectPosition: getImageFocalInfo(product.image_url).objectPosition }}
                          />
                        ) : (
                          <span className="elegance-search-placeholder" aria-hidden="true">
                            <i className="fa-solid fa-box" />
                          </span>
                        )}
                        <span>
                          <strong>{product.name}</strong>
                          {product.price && <small>{product.price}</small>}
                        </span>
                        <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                      </button>
                    )) : (
                      <p className="elegance-search-empty">
                        {featuredProducts.length
                          ? "No products or services match your search."
                          : "No products or services are available yet."}
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}
          </>
        ) : (
          <>
        <aside className="card-promo" aria-label="Create a business card">
          <span>Want a Smart NFC Business Card like this?</span>
          <a
            href="https://calling-card.web.app/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Click here
            <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
          </a>
        </aside>
        <article
          className={`business-card${introPhase === "loading" ? " is-loading" : " is-entering"}${tapRipple ? " is-tapped" : ""}`}
          aria-labelledby="person-name"
          onClick={animateCardTap}
        >
          {tapRipple && (
            <>
              <span
                key={`sweep-${tapRipple.id}`}
                className="card-light-sweep"
                aria-hidden="true"
              />
              <span
                key={`ripple-${tapRipple.id}`}
                className="card-ripple"
                style={{ left: tapRipple.x, top: tapRipple.y }}
                aria-hidden="true"
              />
            </>
          )}
          <header className="app-status-bar" aria-label="Card controls">
            {!routeThemeOverride && (
              <button
                className="status-theme-button"
                type="button"
                onClick={toggleTheme}
                aria-label={
                  isLightMode
                    ? "Switch to dark mode"
                    : "Switch to light mode"
                }
                title={
                  DESIGN_THEME_VALUES.has(baseTheme)
                    ? activeTheme === baseTheme
                      ? `Switch to ${LIGHT_CARD_THEME_VALUES.has(baseTheme) ? "Pitch Black" : "light mode"}`
                      : `Switch back to ${CARD_THEME_LABELS[baseTheme] || baseTheme}`
                    : isLightMode
                      ? (["light", "white", "lavender"].includes(baseTheme) ? "Switch to Pitch Black" : `Switch to ${baseTheme} mode`)
                      : "Switch to light mode"
                }
              >
                <i
                  className={
                    isLightMode ? "fa-solid fa-moon" : "fa-solid fa-sun"
                  }
                  aria-hidden="true"
                />
              </button>
            )}
          </header>

          <div className="profile-column">
            <section className="profile-panel" aria-label="Business owner profile" data-scroll-reveal>
              <div className="profile-halo" aria-hidden="true" />
              {profile.profile_image_url &&
              failedProfileImageUrl !== profile.profile_image_url ? (
                <img
                  className="profile-photo"
                  src={profile.profile_image_url}
                  alt={`Portrait of ${profile.name}`}
                  style={{ objectPosition: getImageFocalInfo(profile.profile_image_url).objectPosition }}
                  onLoad={() =>
                    setProfileImageLoadedUrl(profile.profile_image_url)
                  }
                  onError={() =>
                    setFailedProfileImageUrl(profile.profile_image_url)
                  }
                />
              ) : (
                <div className="profile-photo-placeholder" aria-hidden="true">
                  <i className="fa-solid fa-user" />
                </div>
              )}
            </section>

            {quickContactActions.length > 0 && (
              <nav className="bottom-nav profile-quick-actions" aria-label="Quick contact actions" data-scroll-reveal>
                <div className="bottom-nav-contact-icons">
                  {otherQuickContactActions.map((action) => (
                    <ActionLink action={action} key={action.label} />
                  ))}
                </div>
                {callAction && (
                  <a className="bottom-call-button" href={callAction.href} aria-label={callAction.ariaLabel} data-scroll-reveal>
                    <span>Call</span>
                    <span className="bottom-call-icon" aria-hidden="true">
                      <i className={callAction.icon} />
                    </span>
                  </a>
                )}
              </nav>
            )}
          </div>

          <section className="details-panel" aria-label="Business information">
            <section className="profile-summary-card" aria-labelledby="person-name" data-scroll-reveal>
              <div className="profile-copy" data-scroll-reveal>
                {profile.eyebrow && (
                  <div className="profile-kicker-row">
                    <p className="eyebrow">{profile.eyebrow}</p>
                  </div>
                )}
                <h1 id="person-name">{profile.name}</h1>
                {profile.role && <p className="role">{profile.role}</p>}
              </div>

              <button
                className="save-contact-button"
                data-scroll-reveal
                type="button"
                aria-label={`Save ${profile.business} contact`}
                onClick={downloadContact}
              >
                <span className="save-contact-icon">
                  <i className="fa-solid fa-address-card" aria-hidden="true" />
                </span>
                <span className="save-contact-label">Save contact</span>
                <i className="save-contact-indicator fa-solid fa-download" aria-hidden="true" />
              </button>

              <div className="profile-utility-actions">
                <button
                  className="profile-utility-button"
                  data-scroll-reveal
                  ref={installButton}
                  type="button"
                  aria-label={`Install ${profile.business}`}
                  onClick={installCard}
                >
                  <i className="fa-solid fa-id-card" aria-hidden="true" />
                  <span>Install card</span>
                </button>
                <button
                  className="profile-utility-button"
                  data-scroll-reveal
                  ref={qrButton}
                  type="button"
                  aria-label="Show QR code for this business card"
                  onClick={() => setQrOpen(true)}
                >
                  <i className="fa-solid fa-qrcode" aria-hidden="true" />
                  <span>QR code</span>
                </button>
                {googleReviewUrl && (
                  <a
                    className="profile-utility-button"
                    data-scroll-reveal
                    href={googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Rate us on Google"
                  >
                    <i className="fa-solid fa-star" aria-hidden="true" />
                    <span>Rate us</span>
                  </a>
                )}
              </div>

              {(profile.phone || profile.email || profile.address || profile.address_link) && (
                <div className="contact-list" aria-label="Direct contact details" data-scroll-reveal>
                  {(profile.address || profile.address_link) && (
                    <a
                      href={resolveMapUrl(profile)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-scroll-reveal
                    >
                      <i className="fa-solid fa-location-dot" aria-hidden="true" />
                      <span><small>Business location</small>{profile.address || "View location"}</span>
                    </a>
                  )}
                  {profile.email && (
                    <a href={`mailto:${profile.email}`} data-scroll-reveal>
                      <i className="fa-regular fa-envelope" aria-hidden="true" />
                      <span><small>Email</small>{profile.email}</span>
                    </a>
                  )}
                  {profile.phone && (
                    <div className="contact-detail" data-scroll-reveal>
                      <i className="fa-solid fa-phone" aria-hidden="true" />
                      <span><small>Direct call</small>{profile.phone}</span>
                      <button
                        className="contact-share-button"
                        type="button"
                        onClick={shareCard}
                        aria-label="Share this business card"
                      >
                        <i className="fa-solid fa-share-nodes" aria-hidden="true" />
                        <span>Share</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {actions.some((action) => action.social && !action.payment && action.href && action.href !== "#") && (
              <section className="social-section" aria-labelledby="social-heading" data-scroll-reveal>
                <div className="content-card-heading" data-scroll-reveal>
                  <div>
                    <p className="section-kicker">Find us online</p>
                    <h2 id="social-heading">Connect with us</h2>
                  </div>
                </div>
                <nav className="social-grid" aria-label="Social media links">
                  {actions
                    .filter((action) => action.social && !action.payment && action.href && action.href !== "#")
                    .map((action) => (
                      <ActionLink action={action} key={action.label} />
                    ))}
                </nav>
              </section>
            )}

            {actions.some((action) => action.payment) && (
              <section className="payment-section" aria-labelledby="payment-heading" data-scroll-reveal>
                <div className="content-card-heading" data-scroll-reveal>
                  <div>
                    <p className="section-kicker">Quick and convenient</p>
                    <h2 id="payment-heading">Payment Options</h2>
                  </div>
                </div>
                <nav className="social-grid payment-grid" aria-label="Payment QR codes">
                  {actions
                    .filter((action) => action.payment)
                    .map((action) => (
                      <ActionLink
                        action={action}
                        key={action.id || `${action.icon}-${action.label}`}
                        onPaymentClick={setActivePayment}
                      />
                    ))}
                </nav>
              </section>
            )}

            {(profile.description || featuredProducts[0]?.image_url) && (
              <section className="showcase-frame" aria-labelledby="showcase-heading" data-scroll-reveal>
                {featuredProducts[0]?.image_url && (
                  <div className="showcase-image" data-scroll-reveal>
                    <img
                      src={featuredProducts[0].image_url}
                      alt={featuredProducts[0]?.alt || "Featured work"}
                      loading="lazy"
                      style={{ objectPosition: getImageFocalInfo(featuredProducts[0].image_url).objectPosition }}
                    />
                    <span>
                      {profile.business || "Featured work"}
                    </span>
                  </div>
                )}
                <div className="showcase-heading" data-scroll-reveal>
                  <h2 id="showcase-heading">{profile.business ? `About ${profile.business}` : "About us"}</h2>
                  {(embeddedCard ? featuredProducts.length > 0 : allProducts.length > 0) && (
                    <a
                      className="showcase-shop-link"
                      data-scroll-reveal
                      href={embeddedCard ? "#products-heading" : `/shop${window.location.search}`}
                      aria-label="Visit shop"
                    >
                      <i className="fa-solid fa-store" aria-hidden="true" />
                      <span>Visit shop</span>
                    </a>
                  )}
                </div>
                {profile.description && <p className="description" data-scroll-reveal>{profile.description}</p>}
              </section>
            )}

            {featuredProducts.length > 0 && (
              <section className="product-section" aria-labelledby="products-heading" data-scroll-reveal>
                <div className="product-heading" data-scroll-reveal>
                  <div>
                    <p className="product-kicker">A selection of our work</p>
                    <h2 id="products-heading">Featured services</h2>
                  </div>
                </div>
                <div className="products-grid">
                  {featuredProducts.map((product) => (
                    <article
                      className="product-card"
                      data-scroll-reveal
                      key={product.id || product.name}
                      onClick={() => openProjectModal(product)}
                      role="button"
                      tabIndex={0}
                      aria-label={`View full details of ${product.name}`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openProjectModal(product);
                        }
                      }}
                    >
                      <div className="product-card-info">
                        <h3>{product.name}</h3>
                        {product.price && (
                          <span className="product-card-badge">{product.price}</span>
                        )}
                      </div>
                      <img
                        className="product-image"
                        src={product.image_url}
                        style={{ objectPosition: getImageFocalInfo(product.image_url).objectPosition }}
                        alt={product.alt || product.name}
                        loading="lazy"
                      />
                    </article>
                  ))}
                </div>
              </section>
            )}
          </section>

        </article>
          </>
        )}
      </main>

      {installHelpOpen && (
        <div
          className="modal"
          role="presentation"
          onKeyDown={(event) => {
            if (event.key === "Escape") closeInstallHelp();
          }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeInstallHelp();
          }}
        >
          <section
            className="modal-card install-guide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-title"
          >
            <button
              className="modal-close"
              ref={installCloseButton}
              type="button"
              aria-label="Close install instructions"
              onClick={closeInstallHelp}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <div className="install-guide-icon" aria-hidden="true">
              <i className="fa-solid fa-mobile-screen-button" />
            </div>
            <h2 id="install-title">Install {profile.business}</h2>
            <p className="install-guide-sub">
              {installGuide.subtitle}
            </p>

            <div className="install-device-badge">
              <i className={installGuide.device === "ios" ? "fa-brands fa-apple" : installGuide.device === "android" ? "fa-brands fa-android" : "fa-solid fa-desktop"} aria-hidden="true" />
              <span>{installGuide.browser}</span>
            </div>

            <div className="install-steps-container">
              {installGuide.steps.map((step) => (
                <div className="install-step-card" key={step.num}>
                  <div className="install-step-num">{step.num}</div>
                  <div className="install-step-content">
                    <div className="install-step-title">
                      <i className={step.icon} aria-hidden="true" />
                      <strong>{step.title}</strong>
                    </div>
                    <p className="install-step-detail">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {installGuide.device === "ios" && (
              <div className="install-safari-arrow-tip">
                <i className="fa-solid fa-arrow-down" aria-hidden="true" />
                <span>Tap the Share icon at the bottom of your screen to start</span>
              </div>
            )}

            <button
              className="install-guide-done"
              type="button"
              onClick={closeInstallHelp}
            >
              Got it, let's do it!
            </button>
          </section>
        </div>
      )}

      {qrOpen && (
        <div
          className="modal"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeQR();
          }}
        >
          <section
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-title"
          >
            <button
              className="modal-close"
              ref={closeButton}
              type="button"
              aria-label="Close QR code"
              onClick={closeQR}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="qr-title">Scan to connect</h2>
            <p>Point your phone camera to instantly open {profile.business}&apos;s digital card.</p>

            {/* Permanent QR Code Frame */}
            <div className="qr-frame" id="permanent-qr-container">
              <QRCodeSVG
                id="permanent-card-qr"
                value={
                  profile.custom_qr_url && profile.custom_qr_url.trim()
                    ? profile.custom_qr_url.trim()
                    : window.location.origin
                }
                size={180}
                fgColor="#000000"
                bgColor="#ffffff"
                level="H"
                includeMargin
              />
            </div>

            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
              <div style={{
                fontSize: '0.74rem',
                color: 'var(--screen-muted)',
                background: 'rgba(255, 255, 255, 0.05)',
                padding: '6px 12px',
                borderRadius: 8,
                wordBreak: 'break-all',
                fontFamily: 'monospace'
              }}>
                {profile.custom_qr_url && profile.custom_qr_url.trim()
                  ? profile.custom_qr_url.trim()
                  : window.location.origin}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--screen-control)',
                    border: '1px solid var(--screen-control-border)',
                    color: 'var(--screen-text)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6
                  }}
                  onClick={() => {
                    const svg = document.getElementById('permanent-card-qr');
                    if (!svg) return;
                    const svgData = new XMLSerializer().serializeToString(svg);
                    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
                    const svgUrl = URL.createObjectURL(svgBlob);
                    const downloadLink = document.createElement('a');
                    downloadLink.href = svgUrl;
                    downloadLink.download = `${profile.business.replace(/\s+/g, '-').toLowerCase()}-qr-code.svg`;
                    document.body.appendChild(downloadLink);
                    downloadLink.click();
                    document.body.removeChild(downloadLink);
                    URL.revokeObjectURL(svgUrl);
                    showToast('QR Code downloaded!');
                  }}
                >
                  <i className="fa-solid fa-download" aria-hidden="true" />
                  <span>Download QR</span>
                </button>

                <button
                  type="button"
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--screen-control)',
                    border: '1px solid var(--screen-control-border)',
                    color: 'var(--screen-text)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6
                  }}
                  onClick={() => {
                    const targetUrl = profile.custom_qr_url && profile.custom_qr_url.trim()
                      ? profile.custom_qr_url.trim()
                      : window.location.origin;
                    navigator.clipboard.writeText(targetUrl);
                    showToast('Card link copied to clipboard!');
                  }}
                >
                  <i className="fa-regular fa-copy" aria-hidden="true" />
                  <span>Copy Link</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {activePayment && (
        <div
          className="modal payment-qr-modal"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActivePayment(null);
          }}
        >
          <section
            className="modal-card payment-qr-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-qr-title"
          >
            <button
              className="modal-close"
              type="button"
              aria-label="Close payment QR code"
              onClick={() => setActivePayment(null)}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="payment-qr-title">Pay with {activePayment.label}</h2>
            <p>Scan this QR code with your payment app.</p>
            <div className="payment-qr-image-frame">
              <img src={activePayment.qrImageUrl} alt={`${activePayment.label} payment QR code`} style={{ objectPosition: getImageFocalInfo(activePayment.qrImageUrl).objectPosition }} />
            </div>
            {activePayment.paymentNumber?.trim() && (
              <div className="payment-account-number">
                <div className="payment-account-number-details">
                  <span>Account / phone number</span>
                  <strong>{activePayment.paymentNumber}</strong>
                </div>
                <button
                  className="payment-account-number-copy"
                  type="button"
                  onClick={copyActivePaymentNumber}
                  aria-label={`Copy ${activePayment.label} account number`}
                >
                  <i className="fa-regular fa-copy" aria-hidden="true" />
                  Copy
                </button>
              </div>
            )}
            <button className="payment-qr-download" type="button" onClick={downloadActivePaymentQr}>
              <i className="fa-solid fa-download" aria-hidden="true" />
              Download QR
            </button>
            {activePayment.paymentUrl && (
              <a
                className={`payment-proceed-button payment-proceed-${activePayment.icon}`}
                href={activePayment.paymentUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="payment-proceed-icon" aria-hidden="true">
                  {activePayment.icon === "gcash"
                    ? <img src="/gcash-icon.webp" alt="" />
                    : activePayment.icon === "maya"
                      ? <img src="/maya-icon.png" alt="" />
                      : activePayment.icon === "paypal"
                        ? <img src="/paypal-icon.png" alt="" />
                        : <i className="fa-solid fa-wallet" />}
                </span>
                <span className="payment-proceed-copy">
                  <strong>Continue to {activePayment.label}</strong>
                  <small>Opens payment page in a new tab</small>
                </span>
                <span className="payment-proceed-arrow" aria-hidden="true">
                  <i className="fa-solid fa-arrow-up-right-from-square" />
                </span>
              </a>
            )}
            <p className="payment-qr-hint">Open your payment app on another device, or download this QR to scan it later.</p>
          </section>
        </div>
      )}

      {/* Full Project Details Modal */}
      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          profile={profile}
          onClose={closeProjectModal}
          onOpenLightbox={(idx) => openProjectLightbox(idx)}
          onBrowseProducts={browseEmbeddedProducts}
          embeddedCard={embeddedCard}
        />
      )}

      {/* Lightbox / Fullscreen Image Viewer Modal with Slide Features for Project */}
      {activeProjectImageIndex !== null && projectImages.length > 0 && (
        <ImageLightbox
          images={projectImages}
          activeIndex={activeProjectImageIndex}
          onClose={closeProjectLightbox}
          onNext={nextProjectImage}
          onPrev={prevProjectImage}
          onTouchStart={handleProjectTouchStart}
          onTouchEnd={handleProjectTouchEnd}
        />
      )}

      {/* Super Good Touch Thumb Feedback Layer */}
      {!previewOnly && <TouchThumbLayer />}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
