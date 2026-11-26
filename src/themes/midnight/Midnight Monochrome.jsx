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
import "./Midnight Monochrome.css";
import "../../shared/responsive-toast.css";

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

function escapeVCardText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function createContactVCard(profile, cardUrl) {
  const [givenName = "", ...familyNameParts] = (profile.name || "")
    .trim()
    .split(/\s+/);
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escapeVCardText(familyNameParts.join(" "))};${escapeVCardText(givenName)};;;`,
    `FN:${escapeVCardText(profile.name)}`,
    `ORG:${escapeVCardText(profile.business)}`,
    `TITLE:${escapeVCardText(profile.role)}`,
  ];

  const phone = profile.phoneLink || profile.phone;
  if (phone) lines.push(`TEL;TYPE=WORK,VOICE:${escapeVCardText(phone)}`);
  if (profile.email) lines.push(`EMAIL;TYPE=WORK:${escapeVCardText(profile.email)}`);
  if (cardUrl) lines.push(`URL:${escapeVCardText(cardUrl)}`);
  lines.push("END:VCARD");

  return `${lines.join("\r\n")}\r\n`;
}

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
    address: row.address !== undefined && row.address !== null ? row.address : fallbackProfile.address,
    address_link: row.address_link || row.addressLink || "",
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

function waitForImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;

    function finish() {
      if (settled) return;
      settled = true;
      resolve();
    }

    image.onload = () => {
      if (typeof image.decode === "function") {
        image.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    image.onerror = () => {
      console.error("Failed to load an image needed for the introduction:", src);
      finish();
    };
    image.src = src;

    if (image.complete) {
      if (image.naturalWidth > 0) {
        image.onload();
      } else {
        image.onerror();
      }
    }
  });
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
            <img src={project.image_url} alt={project.alt || project.name} decoding="async" fetchPriority="high" />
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
              <i className="fa-regular fa-envelope" aria-hidden="true" />
              <span>Inquire / Order</span>
            </a>
            <a
              className="project-modal-shop-btn"
              href="/shop"
            >
              <i className="fa-solid fa-store" aria-hidden="true" />
              <span>Visit Shop</span>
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
  const [activeImageIndex, setActiveImageIndex] = useState(null);
  const touchStartX = useRef(null);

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

  useEffect(() => {
    function handlePopState() {
      const hash = window.location.hash;
      if (hash.startsWith("#product-")) {
        setActiveImageIndex(null);
        const productId = hash.replace("#product-", "");
        const found = shopProducts.find((p) => String(p.id || p.name) === productId);
        if (found) {
          setSelectedProduct(found);
        }
      } else {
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

  function handleTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e) {
    if (touchStartX.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 40) {
      if (diff < 0) nextImage();
      else prevImage();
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
  const baseActions = [
    {
      label: "Call",
      icon: "fa-solid fa-phone",
      href: `tel:${profile.phoneLink}`,
      ariaLabel: `Call ${profile.name} at ${profile.phone}`,
    },
    {
      label: "Email",
      icon: "fa-regular fa-envelope",
      href: `mailto:${profile.email}`,
      ariaLabel: `Email ${profile.name}`,
    },
    {
      label: "Text",
      icon: "fa-regular fa-comment-dots",
      href: `sms:${profile.phoneLink}`,
      ariaLabel: `Text ${profile.name}`,
    },
    {
      label: "Location",
      icon: "fa-solid fa-location-dot",
      href: mapUrl,
      ariaLabel: `Find ${profile.business} at ${profile.address}`,
      external: true,
    },
    {
      label: "Facebook",
      icon: "fa-brands fa-facebook-f",
      href: profile.facebook,
      ariaLabel: `${profile.business} on Facebook`,
      external: true,
      social: true,
    },
  ];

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

export default function MidnightMonochrome() {
  /* ── Supabase data ── */
  const [profile, setProfile] = useState(getInitialProfile);
  const [allProducts, setAllProducts] = useState(getInitialProducts);
  const [dataReady, setDataReady] = useState(false);
  const [introImagesReady, setIntroImagesReady] = useState(false);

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
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isAppInstalled, setIsAppInstalled] = useState(false);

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
  const isLightMode = activeTheme === "light" || activeTheme === "white";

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
  const dialogWasOpen = useRef(false);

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

  useEffect(() => {
    function handleMainPopState() {
      const hash = window.location.hash;
      if (hash.startsWith("#project-")) {
        setActiveProjectImageIndex(null);
        const projectId = hash.replace("#project-", "");
        const found = allProducts.find((p) => String(p.id || p.name) === projectId);
        if (found) {
          setSelectedProject(found);
        }
      } else {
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
        red: "#120406",
        blue: "#040a18",
        emerald: "#03140e",
        dark: "#000000",
      };
      metaTheme.setAttribute("content", colors[activeTheme] || "#000000");
    }
  }, [activeTheme]);

  function toggleTheme() {
    let nextTheme;
    if (baseTheme === "light") {
      nextTheme = activeTheme === "light" ? "dark" : "light";
    } else if (baseTheme === "white") {
      nextTheme = activeTheme === "white" ? "dark" : "white";
    } else {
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
            setToast(`${profile?.business} was added to your apps!`);
          }
        }).catch(() => {
          setDialog({ type: "install" });
        });
      }, 300);
    }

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
      setIsAppInstalled(true);
      setToast(`${profile?.business} was added to your apps.`);
    }

    const standaloneMode = window.matchMedia("(display-mode: standalone)");
    function syncDisplayMode() {
      setIsAppInstalled(standaloneMode.matches || navigator.standalone === true);
    }

    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("appinstalled", handleAppInstalled);
    standaloneMode.addEventListener?.("change", syncDisplayMode);

    let pendingFallbackTimer;
    if (pendingInstall) {
      pendingFallbackTimer = setTimeout(() => {
        if (sessionStorage.getItem("pwa-install-pending") === "1") {
          sessionStorage.removeItem("pwa-install-pending");
          setDialog({ type: "install" });
        }
      }, 3000);
    }

    return () => {
      clearTimeout(pendingFallbackTimer);
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("appinstalled", handleAppInstalled);
      standaloneMode.removeEventListener?.("change", syncDisplayMode);
    };
  }, [profile?.business]);

  useEffect(() => {
    if (!dataReady) return undefined;

    let cancelled = false;
    const imageUrls = [
      profile.profile_image_url,
      allProducts.find((product) => product.is_featured !== false)?.image_url,
    ].filter((url, index, urls) => url && urls.indexOf(url) === index);

    setIntroImagesReady(false);
    Promise.all(imageUrls.map(waitForImage)).then(() => {
      if (!cancelled) setIntroImagesReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [dataReady, profile.profile_image_url, allProducts]);

  useEffect(() => {
    if (!dataReady || !introImagesReady) return undefined;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const revealDelay = reducedMotion ? 80 : 800;
    const exitDelay = reducedMotion ? 0 : 500;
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
  }, [dataReady, introImagesReady]);

  useEffect(() => {
    if (qrOpen) closeButton.current?.focus();
  }, [qrOpen]);

  useEffect(() => {
    const isDialogOpen = dialog !== null;
    if (isDialogOpen) {
      dialogWasOpen.current = true;
      installCloseButton.current?.focus();
    } else if (dialogWasOpen.current) {
      dialogWasOpen.current = false;
      installButton.current?.focus();
    }
  }, [dialog]);

  /* ── Toast auto-dismiss ── */
  useEffect(() => {
    if (!toast) return;
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(toastTimer.current);
  }, [toast]);

  const installGuide = getInstallGuide();

  function closeQR() {
    setQrOpen(false);
    window.requestAnimationFrame(() => qrButton.current?.focus());
  }

  function closeDialog() {
    setDialog(null);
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
        setToast("Business card link copied.");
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
        setToast("Business card link copied.");
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Unable to share business card:", error);
        setToast(
          "Unable to share the link. Please copy it from your browser address bar.",
        );
      }
    }
  }

  async function saveContact() {
    const fileBaseName = (profile.name || profile.business || "contact")
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
      .replace(/\s+/g, "-")
      .toLowerCase();
    const fileName = `${fileBaseName || "contact"}.vcf`;
    let contactBlob;

    try {
      contactBlob = new Blob(
        [createContactVCard(profile, window.location.href)],
        { type: "text/vcard;charset=utf-8" },
      );
      const contactFile =
        typeof File === "function"
          ? new File([contactBlob], fileName, { type: "text/vcard;charset=utf-8" })
          : null;

      if (
        contactFile &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [contactFile] })
      ) {
        await navigator.share({
          files: [contactFile],
          title: `Save ${profile.name || profile.business}`,
          text: "Choose Contacts to save this business card.",
        });
        return;
      }

      downloadContactFile(contactBlob, fileName);
      setToast("Contact downloaded. Open the file and tap Save to add it.");
    } catch (error) {
      if (error && error.name === "AbortError") return;

      console.error("Unable to share contact:", error);
      try {
        if (!contactBlob) throw new Error("The vCard file could not be created.");
        downloadContactFile(contactBlob, fileName);
        setToast("Contact downloaded. Open the file and tap Save to add it.");
      } catch (downloadError) {
        console.error("Unable to download contact:", downloadError);
        setToast("Unable to share or download the contact. Please try again.");
      }
    }
  }

  function downloadContactFile(contactBlob, fileName) {
    const fileUrl = URL.createObjectURL(contactBlob);
    const link = document.createElement("a");
    link.href = fileUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
  }

  const installCard = async () => {
    const isInstalled =
      window.matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true;

    if (isInstalled) {
      setToast(`${profile.business} is already open as an app.`);
      return;
    }

    const prompt = installPrompt || window.deferredInstallPrompt;

    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        window.deferredInstallPrompt = null;
        setInstallPrompt(null);
        if (outcome === "accepted") {
          setToast(`${profile.business} was added to your apps!`);
        } else {
          setDialog({ type: "install" });
        }
      } catch (err) {
        console.error("Install prompt failed:", err);
        setDialog({ type: "install" });
      }
      return;
    }

    // No native prompt — show guide directly
    sessionStorage.removeItem("pwa-install-pending");
    setDialog({ type: "install" });
  };

  useEffect(() => {
    if (!qrOpen && !dialog) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        if (dialog) closeDialog();
        else closeQR();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [qrOpen, dialog]);

  if (window.location.pathname.replace(/\/+$/, "") === "/shop") {
    return <ProductShop profile={profile} products={allProducts} />;
  }

  return (
    <>
      {introPhase !== "done" && (
        <div
          className={`digipen-intro-screen${introPhase === "exiting" ? " is-exiting" : ""}`}
          role="status"
          aria-live="polite"
          aria-label="Preparing your introduction"
        >
          <div className="digipen-intro-content">
            <div className="digipen-intro-card">
              <div className="digipen-intro-card-glow" aria-hidden="true" />
              <div className="digipen-intro-card-shine" aria-hidden="true" />

              <div className="digipen-badge">
                <span className="digipen-nfc-wave" aria-hidden="true" />
                <span className="digipen-nfc-wave wave-2" aria-hidden="true" />
                <span className="digipen-chip-icon" aria-hidden="true">
                  <i className="fa-solid fa-wifi" aria-hidden="true" />
                </span>
                <span className="digipen-chip-tag">NFC Smart Card</span>
              </div>

              <div className="digipen-writing-stage">
                <div className="digipen-handwritten-wrap">
                  <span className="digipen-handwritten-name" aria-hidden="true">
                    {profile.name}
                  </span>
                  <span className="digipen-handwritten-underline" aria-hidden="true" />
                  <div className="digipen-pen-stylus-carrier" aria-hidden="true">
                    <svg
                      className="digipen-stylus-svg"
                      viewBox="0 0 36 135"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <rect x="13" y="0" width="10" height="90" rx="5" fill="#e4e4e7" />
                      <rect x="14" y="88" width="8" height="30" rx="2" fill="#a1a1aa" />
                      <polygon points="14,118 22,118 18,135" fill="#71717a" />
                      <circle cx="18" cy="135" r="1.5" fill="#ffffff" />
                    </svg>
                    <div className="digipen-contact-bloom" aria-hidden="true" />
                  </div>
                </div>
              </div>

              <div className="digipen-intro-copy">
                <p className="digipen-intro-role">{profile.role}</p>
                <span className="digipen-intro-business">
                  <i className="fa-solid fa-building" aria-hidden="true" />
                  {profile.business}
                </span>
              </div>
            </div>

            <div className="digipen-intro-loader" role="presentation">
              <span />
            </div>
            <p className="digipen-intro-caption">
              <span className="digipen-intro-loading-dot" aria-hidden="true" />
              Preparing your digital card
            </p>
          </div>
        </div>
      )}

      <main
        ref={pageRef}
        className="digipen-page"
        aria-hidden={introPhase !== "done"}
      >
        <div
          className={`digipen-shell${introPhase === "loading" ? " is-loading" : introPhase === "exiting" ? "" : " is-entering"}`}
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

          <div className="digipen-scroll">
            {/* Portrait Row */}
            <div className="digipen-portrait-row">
              <div className="digipen-portrait-frame">
                {profile.profile_image_url ? (
                  <img
                    src={profile.profile_image_url}
                    alt={`Portrait of ${profile.name}`}
                    loading="eager"
                    fetchPriority="high"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                ) : (
                  <div className="digipen-portrait-placeholder">
                    <i className="fa-solid fa-user-tie" aria-hidden="true" />
                  </div>
                )}
              </div>
            </div>

            {/* Identity */}
            <div className="digipen-identity">
              {profile.eyebrow && (
                <p className="digipen-eyebrow">{profile.eyebrow}</p>
              )}
              <span className="digipen-rule" aria-hidden="true" />
              <h1>{profile.name}</h1>
              <p className="digipen-role">{profile.role}</p>
              <p className="digipen-business">{profile.business}</p>
            </div>

            {/* Quick Action Icons */}
            <div className="digipen-quick-actions" aria-label="Contact and profile actions">
              {actions.map((action) => {
                const instagramIOSHref = action.icon?.includes("instagram")
                  ? getInstagramIOSHref(action.href, navigator.userAgent || "", navigator.maxTouchPoints || 0)
                  : "";
                return (
                  <a
                    key={action.label}
                    href={instagramIOSHref || action.href}
                    aria-label={action.ariaLabel}
                    {...(action.external && !instagramIOSHref
                      ? { target: "_blank", rel: "noopener noreferrer" }
                      : {})}
                  >
                    <i className={action.icon} aria-hidden="true" />
                  </a>
                );
              })}
              <button
                ref={installButton}
                type="button"
                aria-label={`Install ${profile.business}`}
                onClick={installCard}
              >
                <i className="fa-solid fa-download" aria-hidden="true" />
              </button>
              <button
                ref={qrButton}
                type="button"
                aria-label="Show QR code for this business card"
                onClick={() => setQrOpen(true)}
              >
                <i className="fa-solid fa-qrcode" aria-hidden="true" />
              </button>
            </div>

            {/* Work / Featured showcase */}
            {featuredProducts[0] && (
              <div className="digipen-work-section">
                <p className="digipen-section-kicker">Featured Work</p>
                <div className="digipen-crosshair">
                  {featuredProducts[0].image_url ? (
                    <img
                      className="digipen-feature-image"
                      src={featuredProducts[0].image_url}
                      alt={featuredProducts[0].alt || "Showcase"}
                      loading="eager"
                      fetchPriority="high"
                    />
                  ) : (
                    <div className="digipen-feature-placeholder">
                      <i className="fa-solid fa-image" aria-hidden="true" />
                    </div>
                  )}
                  <div className="digipen-feature-caption">
                    <span>
                      {profile.showcase_caption && profile.showcase_caption.trim()
                        ? profile.showcase_caption.trim()
                        : (profile.business || "Products & Services")}
                    </span>
                    <h2>{featuredProducts[0].name}</h2>
                  </div>
                  <button
                    className="digipen-feature-open"
                    type="button"
                    aria-label={`View details for ${featuredProducts[0].name}`}
                    onClick={() => openProjectModal(featuredProducts[0])}
                  >
                    <i className="fa-solid fa-expand" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* About */}
            {profile.description && (
              <div className="digipen-about">
                <h2>About {profile.name.split(" ")[0]}</h2>
                <p><LinkifiedText>{profile.description}</LinkifiedText></p>
              </div>
            )}

            {/* Contact Card */}
            <div className="digipen-contact-card">
              <p className="digipen-section-kicker">Get in touch</p>
              {profile.phone && (
                <a href={`tel:${profile.phoneLink || profile.phone}`}>
                  <i className="fa-solid fa-phone" aria-hidden="true" />
                  <span>
                    <small>Direct call</small>
                    {profile.phone}
                  </span>
                  <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                </a>
              )}
              {profile.email && (
                <a href={`mailto:${profile.email}`}>
                  <i className="fa-regular fa-envelope" aria-hidden="true" />
                  <span>
                    <small>Email</small>
                    {profile.email}
                  </span>
                  <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                </a>
              )}
              {profile.address && (
                <a
                  href={resolveMapUrl(profile)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <i className="fa-solid fa-location-dot" aria-hidden="true" />
                  <span>
                    <small>Business location</small>
                    {profile.address}
                  </span>
                  <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                </a>
              )}
            </div>

            {/* Featured products / services list */}
            {featuredProducts.length > 0 && (
              <div className="digipen-services">
                <p className="digipen-section-kicker">What we do</p>
                <h2>Featured services</h2>
                <div className="digipen-service-list">
                  {featuredProducts.map((product) => (
                    <button
                      key={product.id || product.name}
                      className="digipen-service"
                      type="button"
                      onClick={() => openProjectModal(product)}
                      aria-label={`View full details of ${product.name}`}
                    >
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.alt || product.name}
                          loading="lazy"
                        />
                      ) : (
                        <div className="digipen-service-placeholder">
                          <i className="fa-solid fa-image" aria-hidden="true" />
                        </div>
                      )}
                      <div className="digipen-service-copy">
                        <strong>{product.name}</strong>
                        {product.price && <small>{product.price}</small>}
                      </div>
                      <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <a className="digipen-shop-link" href="/shop">
                  <span>View all products &amp; services</span>
                  <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="digipen-scroll-end" />
          </div>

          {/* Bottom Bar */}
          <div className="digipen-bottom-bar">
            <div className="digipen-bottom-icons">
              <button
                type="button"
                aria-label="Share this business card"
                onClick={shareCard}
              >
                <i className="fa-solid fa-arrow-up-from-bracket" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Save contact"
                onClick={saveContact}
              >
                <i className="fa-regular fa-address-card" aria-hidden="true" />
              </button>
              <button
                className="digipen-install-cta"
                type="button"
                aria-label={`Install ${profile.business}`}
                onClick={installCard}
              >
                <i className="fa-solid fa-download" aria-hidden="true" />
              </button>
            </div>
            <button
              className="digipen-contact-cta"
              type="button"
              onClick={saveContact}
              aria-label={`Save ${profile.name || profile.business} as a contact`}
            >
              <span>Save Contact</span>
              <i className="fa-regular fa-address-card" aria-hidden="true" />
            </button>
          </div>
        </div>
      </main>

      {/* Install Guide Dialog */}
      {dialog?.type === "install" && (
        <div
          className="digipen-overlay"
          role="presentation"
          onKeyDown={(event) => {
            if (event.key === "Escape") closeDialog();
          }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div
            className="digipen-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="digipen-install-title"
          >
            <button
              className="digipen-dialog-close"
              ref={installCloseButton}
              type="button"
              aria-label="Close install instructions"
              onClick={closeDialog}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <p className="digipen-section-kicker">Install App</p>
            <h2 id="digipen-install-title">Install {profile.business}</h2>
            <p>{installGuide.subtitle}</p>

            <div style={{ display: "inline-flex", alignItems: "center", gap: 7, marginTop: 6, padding: "5px 12px", borderRadius: 999, background: "#29292e", fontSize: "0.72rem", fontWeight: 700 }}>
              <i
                className={
                  installGuide.device === "ios"
                    ? "fa-brands fa-apple"
                    : installGuide.device === "android"
                    ? "fa-brands fa-android"
                    : "fa-solid fa-desktop"
                }
                aria-hidden="true"
              />
              <span>{installGuide.browser}</span>
            </div>

            <ol className="digipen-install-steps">
              {installGuide.steps.map((step) => (
                <li key={step.num}>
                  <span>{step.num}</span>
                  <div>
                    <i className={step.icon} aria-hidden="true" style={{ marginRight: 5 }} />
                    <strong>{step.title}</strong>
                    <br />
                    {step.detail}
                  </div>
                </li>
              ))}
            </ol>

            {installGuide.device === "ios" && (
              <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 7, color: "#a1a1aa", fontSize: "0.72rem" }}>
                <i className="fa-solid fa-arrow-down" aria-hidden="true" />
                <span>Tap the Share icon at the bottom of your screen to start</span>
              </div>
            )}

            <button
              style={{
                display: "block",
                width: "100%",
                marginTop: 18,
                padding: "11px 16px",
                borderRadius: 999,
                border: 0,
                background: "#fff",
                color: "#111113",
                fontSize: "0.78rem",
                fontWeight: 750,
                cursor: "pointer",
              }}
              type="button"
              onClick={closeDialog}
            >
              Got it, let&apos;s do it!
            </button>
          </div>
        </div>
      )}

      {/* QR Code Dialog */}
      {qrOpen && (
        <div
          className="digipen-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeQR();
          }}
        >
          <div
            className="digipen-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="digipen-qr-title"
          >
            <button
              className="digipen-dialog-close"
              ref={closeButton}
              type="button"
              aria-label="Close QR code"
              onClick={closeQR}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="digipen-qr-title">Scan to connect</h2>
            <p>Point your phone camera to instantly open {profile.business}&apos;s digital card.</p>

            <div className="digipen-qr-frame" id="digipen-qr-container">
              <QRCodeSVG
                id="digipen-card-qr"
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
            <p className="digipen-qr-caption">
              {profile.custom_qr_url && profile.custom_qr_url.trim()
                ? profile.custom_qr_url.trim()
                : window.location.origin}
            </p>

            <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#29292e",
                  border: "1px solid #3f3f46",
                  color: "#e4e4e7",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
                onClick={() => {
                  const svg = document.getElementById("digipen-card-qr");
                  if (!svg) return;
                  const svgData = new XMLSerializer().serializeToString(svg);
                  const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
                  const svgUrl = URL.createObjectURL(svgBlob);
                  const downloadLink = document.createElement("a");
                  downloadLink.href = svgUrl;
                  downloadLink.download = `${profile.business.replace(/\s+/g, "-").toLowerCase()}-qr-code.svg`;
                  document.body.appendChild(downloadLink);
                  downloadLink.click();
                  document.body.removeChild(downloadLink);
                  URL.revokeObjectURL(svgUrl);
                  setToast("QR Code downloaded!");
                }}
              >
                <i className="fa-solid fa-download" aria-hidden="true" />
                <span>Download QR</span>
              </button>

              <button
                type="button"
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#29292e",
                  border: "1px solid #3f3f46",
                  color: "#e4e4e7",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
                onClick={() => {
                  const targetUrl = profile.custom_qr_url && profile.custom_qr_url.trim()
                    ? profile.custom_qr_url.trim()
                    : window.location.origin;
                  navigator.clipboard.writeText(targetUrl);
                  setToast("Card link copied to clipboard!");
                }}
              >
                <i className="fa-regular fa-copy" aria-hidden="true" />
                <span>Copy Link</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project Details Modal */}
      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          profile={profile}
          onClose={closeProjectModal}
          onOpenLightbox={(idx) => openProjectLightbox(idx)}
        />
      )}

      {/* Project Image Lightbox */}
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

      {/* Touch Thumb Feedback Layer */}
      <TouchThumbLayer />

      {/* Toast Notification */}
      {toast && (
        <div className="digipen-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
