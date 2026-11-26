import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  productsTable,
  profilesTable,
  siteId,
  supabase,
  supabaseUrl,
} from "../../lib/supabase";
import { applyFavicon, applyInstalledAppName, applySiteTitle } from "../../lib/siteSettings";
import { cacheOfflineCardImages, canUseOfflineCard } from "../../lib/offlineCardCache";
import { getInstagramIOSHref, resolveCustomLinkDestination } from "../../lib/customLink";
import LinkifiedText from "../../shared/LinkifiedText";
import "./driver-theme.css";
import "../../shared/responsive-toast.css";

/* ── Fallback data (used until Supabase loads) ── */
const fallbackProfile = {
  name: "",
  business: "",
  role: "",
  phone: "",
  phoneLink: "",
  email: "",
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
  if (!row) return fallbackProfile;
  return {
    name: row.name !== undefined && row.name !== null ? row.name : fallbackProfile.name,
    business: row.business !== undefined && row.business !== null ? row.business : fallbackProfile.business,
    role: row.role !== undefined && row.role !== null ? row.role : fallbackProfile.role,
    phone: row.phone !== undefined && row.phone !== null ? row.phone : fallbackProfile.phone,
    phoneLink: row.phone_link !== undefined && row.phone_link !== null ? row.phone_link : fallbackProfile.phoneLink,
    email: row.email !== undefined && row.email !== null ? row.email : fallbackProfile.email,
    facebook: row.facebook !== undefined && row.facebook !== null ? row.facebook : fallbackProfile.facebook,
    youtube: row.youtube !== undefined && row.youtube !== null ? row.youtube : "",
    description: row.description !== undefined && row.description !== null ? row.description : fallbackProfile.description,
    eyebrow: row.eyebrow !== undefined && row.eyebrow !== null ? row.eyebrow : fallbackProfile.eyebrow,
    showcase_caption: row.showcase_caption || '',
    profile_image_url: row.profile_image_url || fallbackProfile.profile_image_url,
    site_title: row.site_title || '',
    site_icon_url: row.site_icon_url || '',
    app_name: row.app_name || '',
    theme_mode: row.theme_mode || 'dark',
    custom_qr_url: row.custom_qr_url || '',
    custom_links: (() => {
      try {
        if (row.custom_links) {
          return typeof row.custom_links === 'string' ? JSON.parse(row.custom_links) : row.custom_links;
        }
        const cached = localStorage.getItem(`nfc_card_custom_links_${siteId}`);
        if (cached) return JSON.parse(cached);
      } catch (e) {}
      return [];
    })(),
  };
}

/** Normalise Supabase product rows. */
function normalizeProducts(rows) {
  if (!rows || rows.length === 0) return fallbackProducts;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    image_url: r.image_url,
    alt: r.alt,
    description: r.description,
    price: r.price,
    gallery: r.gallery,
    is_featured: r.is_featured ?? true,
  }));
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

function ProjectDetailModal({ project, profile, onClose, onOpenLightbox }) {
  if (!project) return null;

  function buildInquiryEmail() {
    const body = encodeURIComponent(
      `Hi ${profile.name}, I would like to ask about ${project.name}. Please let me know the details and availability.`
    );
    if (profile.phone) {
      return `sms:${profile.phoneLink || profile.phone}?body=${body}`;
    }
    const subject = encodeURIComponent(`Ride / vehicle inquiry: ${project.name}`);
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
            <img src={project.image_url} alt={project.alt || project.name} decoding="async" fetchPriority="high" />
            <span className="project-modal-zoom-hint">
              <i className="fa-solid fa-expand" aria-hidden="true" /> Zoom
            </span>
          </div>
        )}

        <div className="project-modal-body">
          <p className="project-modal-eyebrow">{profile.business} • Driver details</p>
          <h2 id="project-modal-title" className="project-modal-title">{project.name}</h2>

          {project.price && (
            <p className="project-modal-price">{project.price}</p>
          )}

          <div className="project-modal-desc-section">
            <h3>Description</h3>
            <p className="project-modal-desc">
              <LinkifiedText>{project.description || "Contact the driver to ask about this vehicle or service."}</LinkifiedText>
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
                    <img src={imgUrl} alt={`${project.name} photo ${idx + 1}`} loading="lazy" />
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
              <i className={profile.phone ? "fa-solid fa-comment-dots" : "fa-regular fa-envelope"} aria-hidden="true" />
              <span>Ask the driver</span>
            </a>
            <a
              className="project-modal-shop-btn"
              href="/shop"
            >
              <i className="fa-solid fa-store" aria-hidden="true" />
              <span>View all details</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductShop({ profile, products: initialProducts }) {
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
    const body = encodeURIComponent(
      'Hi ' + profile.name + ', I would like to ask about ' + productName +
      '. My pickup and destination are: '
    );
    if (profile.phone) return 'sms:' + (profile.phoneLink || profile.phone) + '?body=' + body;
    const subject = encodeURIComponent('Ride / vehicle inquiry: ' + productName);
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
    <main className="shop-placeholder">
      <TouchThumbLayer />
      {selectedProduct && (
        <section className="shop-product-page" aria-labelledby="shop-product-title">
          <button
            className="shop-product-back"
            type="button"
            onClick={backToProducts}
          >
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            <span>Back to ride details</span>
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
              />
            </div>
            <div className="shop-product-full-content">
              <p className="layout-gallery-eyebrow">{profile.business} • Vehicle information</p>
              <h1 id="shop-product-title">{selectedProduct.name}</h1>
              {selectedProduct.price && (
                <p className="shop-product-full-price">{selectedProduct.price}</p>
              )}
              <div className="shop-product-full-description">
                <h2>Description</h2>
                <p>
                  <LinkifiedText>{selectedProduct.description ||
                    "Contact the driver to ask about this vehicle or service."}
                  </LinkifiedText>
                </p>
              </div>
              <a
                className="shop-order-btn shop-product-full-order"
                href={buildOrderEmail(selectedProduct.name)}
                onClick={(e) => handleOrderEmailClick(e, selectedProduct.name)}
                aria-label={`Ask the driver about ${selectedProduct.name}`}
              >
                <i className={profile.phone ? "fa-solid fa-comment-dots" : "fa-regular fa-envelope"} aria-hidden="true" />
                <span>Ask the driver</span>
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
            <a className="layout-gallery-back" href="/">
              <i className="fa-solid fa-arrow-left" aria-hidden="true" />
              <span>Back to business card</span>
            </a>
            <p className="layout-gallery-eyebrow">{profile.business} • Vehicle information</p>
            <h1>Car Details &amp; Photos</h1>
            <p className="layout-gallery-description">
              View the car photos and details, including plate number, make, model, and other vehicle information.
              Contact the driver with pickup and destination details.
            </p>
          </header>

          <section className="shop-products-grid" aria-label="Driver and vehicle details">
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
                    aria-label={`Ask the driver about ${product.name}`}
                  >
                    <i className={profile.phone ? "fa-solid fa-comment-dots" : "fa-regular fa-envelope"} aria-hidden="true" />
                    <span>Ask the driver</span>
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

function ActionLink({ action }) {
  const instagramIOSHref = action.icon?.includes("instagram")
    ? getInstagramIOSHref(action.href, navigator.userAgent || "", navigator.maxTouchPoints || 0)
    : "";
  return (
    <a
      className={`action${action.social ? ` social social-${action.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}`}
      href={instagramIOSHref || action.href}
      aria-label={action.ariaLabel}
      {...(action.external && !instagramIOSHref
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
    >
      <i className={action.icon} aria-hidden="true" />
      <span>{action.label}</span>
    </a>
  );
}

function getInstallGuide() {
  const userAgent = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(userAgent);
  const isSafari = /^((?!chrome|android).)*safari/i.test(userAgent);

  if (isIOS) {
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

  if (isAndroid) {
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

  if (isSafari) {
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

  return {
    device: "desktop",
    browser: "Computer (Chrome / Brave)",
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

/** Helper to resolve an icon class for custom social/media links if not specified */
function resolveCustomIcon(icon, label = "", url = "") {
  if (icon && icon.trim()) return icon.trim();
  const text = `${label} ${url}`.toLowerCase();
  if (text.includes("tiktok")) return "fa-brands fa-tiktok";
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
  const baseActions = [];
  const phone = profile.phoneLink || profile.phone;

  if (phone) {
    baseActions.push({
      label: "Call",
      icon: "fa-solid fa-phone",
      href: `tel:${profile.phoneLink || profile.phone}`,
      ariaLabel: `Call ${profile.name} at ${profile.phone || profile.phoneLink}`,
    });
    baseActions.push({
      label: "Text",
      icon: "fa-regular fa-comment-dots",
      href: `sms:${profile.phoneLink || profile.phone}`,
      ariaLabel: `Text ${profile.name}`,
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
        .filter((item) => item && (item.label || item.url))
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

  return [...baseActions, ...customLinksList];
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

function App() {
  /* ── Supabase data ── */
  const [profile, setProfile] = useState(getInitialProfile);
  const [allProducts, setAllProducts] = useState(getInitialProducts);
  const [dataReady, setDataReady] = useState(false);

  /* Featured products for the main card, all products for the shop */
  const featuredProducts = allProducts.filter((p) => p.is_featured !== false);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        if (canUseOfflineCard(profile)) return;

        const [profileRes, productsRes] = await Promise.all([
          supabase.from(profilesTable).select("*").limit(1).single(),
          supabase.from(productsTable).select("*").order("sort_order"),
        ]);

        if (cancelled) return;

        if (profileRes.data) {
          const norm = normalizeProfile(profileRes.data);
          setProfile(norm);
          try {
            localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(norm));
            localStorage.setItem("nfc_card_profile_cache", JSON.stringify(norm));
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
              localStorage.setItem(`nfc_card_custom_links_${CACHE_SCOPE}`, JSON.stringify(norm.custom_links));
              localStorage.setItem(`nfc_card_custom_links_${siteId}`, JSON.stringify(norm.custom_links));
            } catch (e) {}
          }
        }
        if (productsRes.data) {
          const normProds = normalizeProducts(productsRes.data);
          setAllProducts(normProds);
          try {
            localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(normProds));
            localStorage.setItem("nfc_card_products_cache", JSON.stringify(normProds));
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
  }, []);

  useEffect(() => {
    cacheOfflineCardImages(profile, allProducts);
  }, [profile, allProducts]);

  /* ── Dynamic browser tab title & favicon ── */
  useEffect(() => {
    if (profile.site_title) {
      applySiteTitle(profile.site_title, false);
    }
    if (profile.site_icon_url) {
      applyFavicon(profile.site_icon_url);
    }
    applyInstalledAppName(profile.site_title || profile.app_name);
  }, [profile.site_title, profile.site_icon_url, profile.app_name]);

  const actions = buildActions(profile);

  const [introPhase, setIntroPhase] = useState("loading");
  const [tapRipple, setTapRipple] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);
  // Active theme follows the saved profile theme, with a paired light/dark toggle.
  const baseTheme = profile.theme_mode || "dark";
  const [themeOverride, setThemeOverride] = useState(() => {
    try {
      const stored = localStorage.getItem(USER_THEME_KEY);
      const storedBase = localStorage.getItem(USER_THEME_BASE_KEY);
      if (stored && storedBase === baseTheme) {
        return stored;
      }
    } catch (e) {}
    return null;
  });

  const activeTheme = themeOverride || baseTheme;
  const isLightMode = ["light", "white", "lavender", "gcash", "driver"].includes(activeTheme);

  // Keep the visitor's theme toggle only while it belongs to the current default theme.
  useEffect(() => {
    try {
      const storedBase = localStorage.getItem(USER_THEME_BASE_KEY);
      if (storedBase && storedBase !== baseTheme) {
        localStorage.removeItem(USER_THEME_KEY);
        localStorage.removeItem(USER_THEME_BASE_KEY);
        setThemeOverride(null);
      }
    } catch (e) {}
  }, [baseTheme]);

  const toastTimer = useRef(null);
  const rippleTimer = useRef(null);
  const pageRef = useRef(null);
  const qrButton = useRef(null);
  const closeButton = useRef(null);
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
        const found = allProducts.find((p) => String(p.id || p.name) === projectId);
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
  }, [allProducts]);

  function openProjectModal(product) {
    setSelectedProject(product);
    setActiveProjectImageIndex(null);
    const projectKey = encodeURIComponent(String(product.id || product.name));
    window.history.pushState({ view: "project", id: projectKey }, "", `#project-${projectKey}`);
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
    window.history.scrollRestoration = "manual";
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", activeTheme);
    if (document.body) {
      document.body.setAttribute("data-theme", activeTheme);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const colors = {
        light: "#f4f0e8",
        white: "#ffffff",
        lavender: "#f2effa",
        red: "#120406",
        blue: "#040a18",
        gcash: "#007DFE",
        driver: "#153653",
        emerald: "#03140e",
        dark: "#000000",
      };
      metaTheme.setAttribute("content", colors[activeTheme] || "#000000");
    }
  }, [activeTheme]);

  function toggleTheme() {
    let nextTheme;
    if (baseTheme === "light") {
      // Warm Beige is light mode; dark mode is Pitch Black
      nextTheme = activeTheme === "light" ? "dark" : "light";
    } else if (baseTheme === "white" || baseTheme === "lavender" || baseTheme === "gcash" || baseTheme === "driver") {
      // Light themes pair with Pitch Black for the visitor theme toggle.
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
    const pendingInstall = sessionStorage.getItem("pwa-install-pending") === "1";

    function tryAutoInstall(prompt) {
      if (!pendingInstall || !prompt) return;
      sessionStorage.removeItem("pwa-install-pending");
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
  }, [profile.business]);

  useEffect(() => {
    // Only begin exiting the intro screen once the latest data is ready from Supabase
    if (!dataReady) return undefined;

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
  }, [dataReady]);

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

  function createContactFile() {
    const escapeVCardValue = (value) =>
      String(value || "")
        .replace(/\\/g, "\\\\")
        .replace(/\r?\n/g, "\\n")
        .replace(/([,;])/g, "\\$1");
    const phone = profile.phoneLink || profile.phone;
    const filename = (profile.name || profile.business || "business-contact")
      .trim()
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_|_$/g, "");
    const fields = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${escapeVCardValue(profile.name)}`,
      profile.name && `N:${escapeVCardValue(profile.name)};;;;`,
      profile.business && `ORG:${escapeVCardValue(profile.business)}`,
      profile.role && `TITLE:${escapeVCardValue(profile.role)}`,
      phone && `TEL;TYPE=CELL:${escapeVCardValue(phone)}`,
      profile.email && `EMAIL:${escapeVCardValue(profile.email)}`,
      `URL:${escapeVCardValue(window.location.href)}`,
      "END:VCARD",
    ].filter(Boolean);
    const fileName = `${filename || "business-contact"}.vcf`;
    const contents = fields.join("\r\n");
    const blob =
      typeof File === "function"
        ? new File([contents], fileName, { type: "text/vcard;charset=utf-8" })
        : new Blob([contents], { type: "text/vcard;charset=utf-8" });
    return {
      blob,
      fileName,
      shareableFile: typeof File === "function" && blob instanceof File ? blob : null,
    };
  }

  function downloadContactFile(contactFile) {
    const url = URL.createObjectURL(contactFile.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = contactFile.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Contact file downloaded. Open it and tap Save in Contacts.");
  }

  async function addToContacts() {
    const contactFile = createContactFile();
    const shareableFile = contactFile.shareableFile;
    const shareContact =
      typeof navigator.share === "function" && shareableFile !== null;
    const canShareFile =
      shareContact &&
      (typeof navigator.canShare !== "function" ||
        navigator.canShare({ files: [shareableFile] }));

    if (!canShareFile) {
      downloadContactFile(contactFile);
      return;
    }

    try {
      await navigator.share({
        files: [shareableFile],
        title: `Save ${profile.name || profile.business || "contact"}`,
      });
      showToast("Choose Contacts in the share menu, then tap Save.");
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error("Unable to share contact file:", error);
      downloadContactFile(contactFile);
    }
  }

  async function installCard() {
    const isInstalled =
      window.matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true;

    if (isInstalled) {
      showToast(`${profile.business} is already open as an app.`);
      return;
    }

    // Re-check the global in case React state missed the early event
    const prompt = installPrompt || window.deferredInstallPrompt;

    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        window.deferredInstallPrompt = null;
        setInstallPrompt(null);
        if (outcome === "accepted") {
          showToast(`${profile.business} was added to your apps!`);
        } else {
          setInstallHelpOpen(true);
        }
      } catch (err) {
        console.error("Install prompt failed:", err);
        setInstallHelpOpen(true);
      }
      return;
    }

    // No native prompt — Chrome may have already installed this app
    // or its cooldown is active. Show the guide directly.
    sessionStorage.removeItem("pwa-install-pending");
    setInstallHelpOpen(true);
  }

  useEffect(() => {
    if (!qrOpen && !installHelpOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        if (installHelpOpen) closeInstallHelp();
        else closeQR();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [qrOpen, installHelpOpen]);

  if (window.location.pathname.replace(/\/+$/, "") === "/shop") {
    return <ProductShop profile={profile} products={allProducts} />;
  }

  return (
    <>
      {introPhase !== "done" && (
        <div
          className={`intro-screen${introPhase === "exiting" ? " is-exiting" : ""}`}
          role="status"
          aria-live="polite"
          aria-label="Preparing your introduction"
        >
          <div className="intro-content intro-driver-content">
            <div className="intro-driver-scene" aria-hidden="true">
              <div className="intro-scene-glow" />
              <div className="intro-speed-lines intro-speed-lines-back" />
              <div className="intro-road">
                <span className="intro-road-line" />
                <span className="intro-road-line" />
                <span className="intro-road-line" />
              </div>
              <div className="intro-car">
                <span className="intro-car-shadow" />
                <svg className="intro-car-art" viewBox="0 0 440 190" role="presentation">
                  <defs>
                    <linearGradient id="carPaint" x1="0" y1="0" x2="0.8" y2="1">
                      <stop offset="0" stopColor="#9cb6c9" />
                      <stop offset="0.16" stopColor="#456780" />
                      <stop offset="0.42" stopColor="#19374e" />
                      <stop offset="0.72" stopColor="#102435" />
                      <stop offset="1" stopColor="#07131e" />
                    </linearGradient>
                    <linearGradient id="carGlass" x1="0" y1="0" x2="0.9" y2="1">
                      <stop offset="0" stopColor="#7f9bad" />
                      <stop offset="0.15" stopColor="#1c3446" />
                      <stop offset="0.65" stopColor="#0b1a28" />
                      <stop offset="1" stopColor="#263f51" />
                    </linearGradient>
                    <linearGradient id="carFrontLight" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0" stopColor="#ffffff" />
                      <stop offset="1" stopColor="#9bdfff" />
                    </linearGradient>
                    <linearGradient id="carRearLight" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0" stopColor="#ff5364" />
                      <stop offset="1" stopColor="#a80f2d" />
                    </linearGradient>
                    <radialGradient id="rimMetal">
                      <stop offset="0" stopColor="#d5e0e8" />
                      <stop offset=".48" stopColor="#7d929f" />
                      <stop offset="1" stopColor="#273845" />
                    </radialGradient>
                  </defs>
                  <ellipse cx="224" cy="158" rx="174" ry="11" fill="#02070c" opacity=".58" />
                  <path d="M28 127 35 107q4-11 19-17l40-13 42-8 35-31q12-10 29-11l51-2q22 0 38 16l27 28 59 9q18 3 27 13l16 19q5 6 3 13l-3 11-22 7h-14c-1-26-17-42-42-42s-41 17-42 42H148c-1-26-17-42-42-42s-42 17-43 42l-24-3-12-8q-5-4 1-13z" fill="url(#carPaint)" stroke="#a9c0d0" strokeWidth="1.4" />
                  <path d="m139 67 39-32q9-7 23-8l30-1-4 42zM238 26l13-1q17 0 29 13l27 30h-71z" fill="url(#carGlass)" stroke="#91aabb" strokeWidth="1.3" />
                  <path d="m177 37 27 31m38-42-2 43" fill="none" stroke="#9bb0bd" strokeWidth="1.2" opacity=".68" />
                  <path d="M45 103q40-19 89-22m104-8q59 3 104 14" fill="none" stroke="#d7e3eb" strokeWidth="1.5" opacity=".42" />
                  <path d="M151 77 139 119m106-47 4 44m-65-38-1 32" fill="none" stroke="#071521" strokeWidth="2" opacity=".8" />
                  <path d="M184 93h17m54-3h18" stroke="#b8c9d4" strokeWidth="2" strokeLinecap="round" opacity=".72" />
                  <path d="M35 105 54 100l-5 10-20 5z" fill="url(#carRearLight)" />
                  <path d="m397 96 17 7 9 12-19 1-14-9z" fill="url(#carFrontLight)" />
                  <path d="M402 101 427 116l-25-5z" fill="#b9eaff" opacity=".2" />
                  <path d="M51 128h25m251 0h45" fill="none" stroke="#7590a2" strokeWidth="2" opacity=".72" />
                  <path d="M146 143h166" fill="none" stroke="#9bb5c6" strokeWidth="2" opacity=".7" />
                  <path d="M208 148h44" fill="none" stroke="var(--screen-accent)" strokeWidth="2" strokeLinecap="round" opacity=".8" />
                  <g className="intro-car-wheel">
                    <circle cx="106" cy="127" r="29" fill="#070d13" stroke="#738897" strokeWidth="3" />
                    <circle cx="106" cy="127" r="22" fill="#182630" stroke="#b8c6cf" strokeWidth="2" />
                    <circle cx="106" cy="127" r="17" fill="url(#rimMetal)" stroke="#e0e7ec" strokeWidth="1" />
                    <path d="M106 111v32m-16-16h32m-27-11 22 22m0-22-22 22" fill="none" stroke="#203341" strokeWidth="3" />
                    <circle cx="106" cy="127" r="4" fill="#d2dce2" />
                  </g>
                  <g className="intro-car-wheel">
                    <circle cx="347" cy="127" r="29" fill="#070d13" stroke="#738897" strokeWidth="3" />
                    <circle cx="347" cy="127" r="22" fill="#182630" stroke="#b8c6cf" strokeWidth="2" />
                    <circle cx="347" cy="127" r="17" fill="url(#rimMetal)" stroke="#e0e7ec" strokeWidth="1" />
                    <path d="M347 111v32m-16-16h32m-27-11 22 22m0-22-22 22" fill="none" stroke="#203341" strokeWidth="3" />
                    <circle cx="347" cy="127" r="4" fill="#d2dce2" />
                  </g>
                </svg>
                <span className="intro-headlight-beam" />
              </div>
              <div className="intro-speed-lines intro-speed-lines-front" />
              <span className="intro-scene-label"><i className="fa-solid fa-location-dot" /> ON THE WAY</span>
            </div>
            <div className="intro-driver-copy">
              {profile.business && (
                <span className="intro-business">
                  <i className="fa-solid fa-car-side" aria-hidden="true" />
                  {profile.business}
                </span>
              )}
              <h1 className="intro-brand">{profile.name || "Your Driver"}</h1>
              <p className="intro-role">Your ride. Your destination.</p>
              <div className="intro-loader" role="presentation"><span /></div>
              <p className="intro-caption">
                <span className="intro-loading-dot" aria-hidden="true" />
                Getting your ride ready
              </p>
            </div>
          </div>
        </div>
      )}

      <main
        ref={pageRef}
        className="page"
        aria-hidden={introPhase !== "done"}
      >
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
            <span className="status-time">10:09</span>
            <span className="phone-notch" aria-hidden="true">
              <i />
              <i />
            </span>
            <div className="status-indicators">
              <i className="fa-solid fa-signal" aria-hidden="true" />
              <i className="fa-solid fa-wifi" aria-hidden="true" />
              <i className="fa-solid fa-battery-full" aria-hidden="true" />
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
                  isLightMode
                    ? (["light", "white", "lavender", "gcash", "driver"].includes(baseTheme) ? "Switch to Pitch Black" : `Switch to ${baseTheme} mode`)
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
            </div>
          </header>

          <div className="profile-column">
            <section className="profile-panel" aria-label="Business owner profile">
              <div className="profile-halo" aria-hidden="true" />
              <div className="profile-avatar-frame">
                {profile.profile_image_url ? (
                  <img
                    className="profile-photo"
                    src={profile.profile_image_url}
                    alt={`Portrait of ${profile.name}`}
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                ) : (
                  <div className="profile-photo-placeholder" aria-hidden="true">
                    <i className="fa-solid fa-user" />
                  </div>
                )}
              </div>
              <div className="profile-identity">
                <h1 id="person-name">{profile.name}</h1>
                <p className="role">Transport Network Vehicle Service</p>
                {profile.business && (
                  <div className="company-name">
                    <i className="fa-solid fa-id-card" aria-hidden="true" />
                    <span>{profile.business}</span>
                  </div>
                )}
              </div>
            </section>
          </div>

          <section className="details-panel" aria-label="Driver information">
            <section className="profile-summary-card contact-card" aria-label="Contact and social links">
              {(profile.phone || profile.email) && (
                <nav className="profile-quick-actions" aria-label="Quick contact actions">
                  {profile.phone && (
                    <a className="contact-cta contact-cta-call" href={`tel:${profile.phoneLink || profile.phone}`}>
                      <i className="fa-solid fa-phone" aria-hidden="true" />
                      <span>Call driver</span>
                    </a>
                  )}
                  {profile.phone && (
                    <a className="contact-cta contact-cta-email" href={`sms:${profile.phoneLink || profile.phone}`}>
                      <i className="fa-solid fa-comment-dots" aria-hidden="true" />
                      <span>Text driver</span>
                    </a>
                  )}
                  {!profile.phone && profile.email && (
                    <a className="contact-cta contact-cta-email" href={`mailto:${profile.email}`}>
                      <i className="fa-solid fa-envelope" aria-hidden="true" />
                      <span>Email driver</span>
                    </a>
                  )}
                </nav>
              )}

              {(profile.phone || profile.email) && <div className="contact-divider" />}

              {(profile.phone || profile.email) && (
                <div className="contact-list contact-card-details" aria-label="Driver contact details">
                  {profile.phone && (
                    <a href={`tel:${profile.phoneLink || profile.phone}`}>
                      <span className="contact-detail-icon"><i className="fa-solid fa-phone" aria-hidden="true" /></span>
                      <span>{profile.phone}</span>
                    </a>
                  )}
                  {profile.email && (
                    <a href={`mailto:${profile.email}`}>
                      <span className="contact-detail-icon"><i className="fa-solid fa-envelope" aria-hidden="true" /></span>
                      <span>{profile.email}</span>
                    </a>
                  )}
                </div>
              )}

              {actions.some((action) => action.social && action.href && action.href !== "#") && (
                <>
                  {(profile.phone || profile.email) && <div className="contact-divider" />}
                  <nav className="social-grid contact-social-grid" aria-label="Social media links">
                    {actions
                      .filter((action) => action.social && action.href && action.href !== "#")
                      .map((action) => (
                        <ActionLink action={action} key={action.label} />
                      ))}
                  </nav>
                </>
              )}
            </section>

            <button
              className="save-contact-button"
              type="button"
              onClick={addToContacts}
            >
              <i className="fa-solid fa-user-plus" aria-hidden="true" />
              <span>Add to Contacts</span>
            </button>

            <nav className="profile-utility-actions card-footer-actions" aria-label="More card actions">
              <button
                className="profile-utility-button"
                ref={installButton}
                type="button"
                aria-label={`Install ${profile.business}`}
                onClick={installCard}
              >
                <i className="fa-solid fa-download" aria-hidden="true" />
                <span>Install card</span>
              </button>
              <span className="utility-divider" aria-hidden="true">|</span>
              <button
                className="profile-utility-button"
                ref={qrButton}
                type="button"
                aria-label="Show QR code for this business card"
                onClick={() => setQrOpen(true)}
              >
                <i className="fa-solid fa-qrcode" aria-hidden="true" />
                <span>QR code</span>
              </button>
              <span className="utility-divider" aria-hidden="true">|</span>
              <button
                className="profile-utility-button"
                type="button"
                aria-label="Share this business card"
                onClick={shareCard}
              >
                <i className="fa-solid fa-arrow-up-from-bracket" aria-hidden="true" />
                <span>Share</span>
              </button>
            </nav>

            {featuredProducts[0]?.image_url && (
              <section className="showcase-frame additional-profile-info" aria-label="Featured work">
                <div className="showcase-image">
                  <img
                    src={featuredProducts[0].image_url}
                    alt={featuredProducts[0]?.alt || "Featured vehicle or service"}
                    loading="lazy"
                  />
                  <span>
                    {profile.showcase_caption && profile.showcase_caption.trim()
                      ? profile.showcase_caption.trim()
                      : (profile.business || "Featured work")}
                  </span>
                </div>
              </section>
            )}

            {featuredProducts.length > 0 && (
              <section className="product-section" aria-labelledby="products-heading">
                <div className="product-heading">
                  <div>
                    <p className="product-kicker">VEHICLE INFORMATION</p>
                    <h2 id="products-heading">Car Details &amp; Photos</h2>
                  </div>
                </div>
                <div className="products-grid">
                  {featuredProducts.map((product) => (
                    <article
                      className="product-card"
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

      {/* Full Project Details Modal */}
      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          profile={profile}
          onClose={closeProjectModal}
          onOpenLightbox={(idx) => openProjectLightbox(idx)}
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
      <TouchThumbLayer />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
