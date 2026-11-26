import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  productsTable,
  profilesTable,
  siteId,
  supabase,
} from "../../lib/supabase";
import { applyFavicon, applyInstalledAppName, applySiteTitle } from "../../lib/siteSettings";
import { getInstagramIOSHref, resolveCustomLinkDestination } from "../../lib/customLink";
import { getInstallMethod } from "../../lib/installPlatform";
import { copyPaymentNumberToClipboard, downloadPaymentQrImage } from "../../lib/paymentQr";
import {
  getPaymentPlatformFallbackIcon,
  getPaymentPlatformLogoUrl,
} from "../../shared/paymentPlatforms";
import "./scrapboard.css";

const SCRAPBOARD_THEME_MODES = new Set([
  "dark",
  "light",
  "red",
  "blue",
  "white",
  "lavender",
  "emerald",
]);

function getPaymentIcon(platform) {
  const normalizedPlatform = String(platform || "").toLowerCase();
  if (normalizedPlatform === "gcash") return "fa-solid fa-g";
  if (normalizedPlatform === "maya" || normalizedPlatform === "maya-bank") return "fa-solid fa-m";
  if (normalizedPlatform === "bdo") return "fa-solid fa-gift";
  return getPaymentPlatformFallbackIcon(platform);
}

function getSocialClass(label = "") {
  const normalizedLabel = String(label || "").toLowerCase();
  if (normalizedLabel.includes("tiktok")) return "tiktok";
  if (normalizedLabel.includes("instagram")) return "instagram";
  if (normalizedLabel.includes("facebook")) return "facebook";
  if (normalizedLabel.includes("messenger")) return "messenger";
  if (normalizedLabel.includes("youtube")) return "youtube";
  return "other";
}

function escapeVCardText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function createVCard(profile) {
  const [givenName = "", ...familyName] = String(profile.name || "").trim().split(/\s+/);
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escapeVCardText(familyName.join(" "))};${escapeVCardText(givenName)};;;`,
    `FN:${escapeVCardText(profile.name)}`,
    `ORG:${escapeVCardText(profile.business)}`,
    `TITLE:${escapeVCardText(profile.role)}`,
  ];
  const phone = profile.phone_link || profile.phone;
  if (phone) lines.push(`TEL;TYPE=WORK,VOICE:${escapeVCardText(phone.replace(/^(tel:)/i, ""))}`);
  if (profile.email) lines.push(`EMAIL;TYPE=WORK:${escapeVCardText(profile.email)}`);
  lines.push(`URL:${escapeVCardText(window.location.href)}`, "END:VCARD");
  return `${lines.join("\r\n")}\r\n`;
}

function getInstallHelpMessage() {
  const userAgent = navigator.userAgent || "";
  const method = getInstallMethod({
    userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
  });

  if (method === "ios") {
    return "In Safari on your iPhone or iPad, tap Share, then choose Add to Home Screen.";
  }
  if (method === "android-manual") {
    return "Open your browser menu and choose Install app or Add to Home screen.";
  }
  if (method === "mac-safari") {
    return "In Safari, choose File, then Add to Dock.";
  }
  if (/Firefox/i.test(userAgent)) {
    return "Firefox on computers does not support installing pages as apps. Open this card in Chrome or Edge and choose its Install option.";
  }
  if (/Edg\//.test(userAgent)) {
    return "In Microsoft Edge, open the menu and choose Apps, then Install this site as an app.";
  }
  if (/Chrome\//.test(userAgent) && !/OPR\//.test(userAgent)) {
    return "In Chrome, open the menu and choose Save and share, then Install page as app.";
  }
  return "Open your browser menu and choose Install this page as an app or Create shortcut.";
}

function getPhoneHref(value, protocol = "tel") {
  const phone = String(value || "").replace(/^(?:tel|sms):/i, "").replace(/[^\d+]/g, "");
  return phone ? `${protocol}:${phone}` : "";
}

function getMapHref(profile) {
  const link = String(profile.address_link || "").trim();
  if (link) {
    try {
      const url = new URL(link);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(link)}`;
    }
  }
  return profile.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(profile.address)}`
    : "";
}

function normalizeProfile(row) {
  let customLinks = row?.custom_links || [];
  if (typeof customLinks === "string") {
    try {
      customLinks = JSON.parse(customLinks);
    } catch (error) {
      console.error("Could not parse Scrapboard social and payment links:", error);
      customLinks = [];
    }
  }

  return {
    ...(row || {}),
    name: row?.name || "",
    business: row?.business || "",
    role: row?.role || "",
    eyebrow: row?.eyebrow || "",
    phone: row?.phone || "",
    phone_link: row?.phone_link || "",
    email: row?.email || "",
    address: row?.address || "",
    address_link: row?.address_link || "",
    description: row?.description || "",
    profile_image_url: row?.profile_image_url || "",
    site_title: row?.site_title || "",
    site_icon_url: row?.site_icon_url || "",
    app_name: row?.app_name || "",
    theme_mode: SCRAPBOARD_THEME_MODES.has(row?.theme_mode) ? row.theme_mode : "dark",
    show_featured_rates: row?.show_featured_rates !== false,
    custom_qr_url: row?.custom_qr_url || "",
    custom_links: Array.isArray(customLinks) ? customLinks : [],
  };
}

function normalizeProducts(rows) {
  return (rows || []).map((product) => ({
    ...product,
    gallery: Array.isArray(product.gallery) ? product.gallery : [],
    is_featured: Boolean(product.is_featured),
    is_hidden: Boolean(product.is_hidden),
  }));
}

export default function Scrapboard() {
  const [profile, setProfile] = useState(() => normalizeProfile(null));
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [introPhase, setIntroPhase] = useState("loading");
  const [profileImageLoadedUrl, setProfileImageLoadedUrl] = useState("");
  const [failedProfileImageUrl, setFailedProfileImageUrl] = useState("");
  const [productDialog, setProductDialog] = useState(null);
  const [paymentDialog, setPaymentDialog] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(() => window.deferredInstallPrompt || null);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [activeFeaturedSlide, setActiveFeaturedSlide] = useState(0);
  const [swipeAnimation, setSwipeAnimation] = useState(null);
  const [motionReady, setMotionReady] = useState(false);
  const revealRootRef = useRef(null);
  const phoneRef = useRef(null);
  const introImageRef = useRef(null);
  const swipeStartRef = useRef(null);
  const suppressFeaturedClickRef = useRef(false);
  const activeFeaturedButtonRef = useRef(null);
  const focusActiveSlideRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadCardData() {
      try {
        const [profileResult, productsResult] = await Promise.all([
          supabase.from(profilesTable).select("*").eq("site_id", siteId).maybeSingle(),
          supabase.from(productsTable).select("*").eq("site_id", siteId).order("sort_order"),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (productsResult.error) throw productsResult.error;
        if (cancelled) return;
        setProfile(normalizeProfile(profileResult.data));
        setProducts(normalizeProducts(productsResult.data));
      } catch (error) {
        console.error("Could not load Scrapboard card data:", error);
        if (!cancelled) setLoadError("We couldn’t load this card right now. Please try again later.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadCardData();
    return () => { cancelled = true; };
  }, []);

  const profileImageReady =
    !profile.profile_image_url
    || profileImageLoadedUrl === profile.profile_image_url
    || failedProfileImageUrl === profile.profile_image_url;

  useEffect(() => {
    const imageUrl = profile.profile_image_url;
    const image = introImageRef.current;
    if (!imageUrl || !image?.complete) return;
    if (image.naturalWidth > 0) {
      setProfileImageLoadedUrl(imageUrl);
    } else {
      setFailedProfileImageUrl(imageUrl);
    }
  }, [profile.profile_image_url]);

  useEffect(() => {
    const phone = phoneRef.current;
    if (phone) phone.inert = introPhase !== "done";
  }, [introPhase]);

  useEffect(() => {
    if (loading || !profileImageReady) return undefined;

    const reducedMotion = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
    const revealDelay = reducedMotion ? 80 : 1050;
    const exitDuration = reducedMotion ? 0 : 550;
    const revealTimer = window.setTimeout(() => setIntroPhase("exiting"), revealDelay);
    const finishTimer = window.setTimeout(
      () => setIntroPhase("done"),
      revealDelay + exitDuration,
    );

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(finishTimer);
    };
  }, [loading, profile.profile_image_url, profileImageReady]);

  useEffect(() => {
    const handleInstallAvailable = (event) => {
      event.preventDefault();
      window.deferredInstallPrompt = event;
      setInstallPrompt(event);
    };
    const handleInstallReady = () => {
      if (window.deferredInstallPrompt) {
        setInstallPrompt(window.deferredInstallPrompt);
      }
    };
    const handleInstalled = () => {
      window.deferredInstallPrompt = null;
      window.__pwaInstalled = true;
      setInstallPrompt(null);
      setInstallHelpOpen(false);
      setToast(`${profile.business || profile.name || "This card"} was added to your apps.`);
    };
    if (window.deferredInstallPrompt) {
      setInstallPrompt(window.deferredInstallPrompt);
    }
    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("app-install-ready", handleInstallReady);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("app-install-ready", handleInstallReady);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [profile.business, profile.name]);

  useEffect(() => {
    if (profile.site_title) applySiteTitle(profile.site_title, false);
    if (profile.site_icon_url) applyFavicon(profile.site_icon_url);
    applyInstalledAppName(profile.site_title || profile.app_name || profile.business);
  }, [profile.app_name, profile.business, profile.site_icon_url, profile.site_title]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setProductDialog(null);
        setPaymentDialog(null);
        setQrOpen(false);
        setInstallHelpOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  const socials = useMemo(() => {
    const links = profile.custom_links
      .filter((link) => link && link.type !== "payment")
      .map((link) => ({ ...link, destination: resolveCustomLinkDestination(link) }))
      .filter((link) => link.destination.href);
    const legacy = [
      { icon: "fa-brands fa-facebook-f", label: "Facebook", url: profile.facebook },
      { icon: "fa-brands fa-youtube", label: "YouTube", url: profile.youtube },
    ];
    for (const link of legacy) {
      if (link.url && !links.some((item) => item.icon?.includes(link.label.toLowerCase()))) {
        links.push({ ...link, destination: resolveCustomLinkDestination(link) });
      }
    }
    return links;
  }, [profile.custom_links, profile.facebook, profile.youtube]);

  const payments = useMemo(
    () => profile.custom_links.filter((link) => link?.type === "payment" && link.qr_image_url),
    [profile.custom_links],
  );

  const copyPaymentNumber = async () => {
    const paymentNumber = paymentDialog?.payment_number?.trim();
    if (!paymentNumber) return;

    try {
      await copyPaymentNumberToClipboard(paymentNumber);
      setToast("Payment number copied.");
    } catch (error) {
      console.error("Could not copy the payment number:", error);
      setToast("Could not copy the payment number.");
    }
  };

  const downloadPaymentQr = async () => {
    if (!paymentDialog?.qr_image_url) return;

    try {
      await downloadPaymentQrImage(paymentDialog.qr_image_url, paymentDialog.label);
    } catch (error) {
      console.error("Could not download the payment QR image:", error);
      setToast("Could not download the QR image. Please try again.");
    }
  };

  const visibleProducts = products.filter((product) => !product.is_hidden);
  const featuredProducts = visibleProducts.filter((product) => product.is_featured);
  const hasVisibleFeaturedRates = Boolean(profile.show_featured_rates && featuredProducts.length > 0);
  const categoryProducts = visibleProducts.filter((product) => !product.is_featured);
  const featuredSlides = useMemo(() => {
    const seenImages = new Set();
    const productSlides = featuredProducts.flatMap((product, productIndex) => {
      const slides = [];
      const productImage = String(product.image_url || "").trim();
      if (productImage) {
        slides.push({
          id: `product-${product.id || productIndex}`,
          image: productImage,
          alt: product.alt || product.name || "Featured product",
          name: product.name || "Featured product",
          product,
        });
      }
      product.gallery.forEach((image, imageIndex) => {
        const galleryImage = String(image || "").trim();
        if (!galleryImage) return;
        slides.push({
          id: `gallery-${product.id || productIndex}-${imageIndex}`,
          image: galleryImage,
          alt: `${product.name || "Featured product"} image ${imageIndex + (productImage ? 2 : 1)}`,
          name: product.name || "Featured product",
          product,
        });
      });
      return slides.filter((slide) => {
        const imageIdentity = slide.image.split("#", 1)[0];
        if (seenImages.has(imageIdentity)) return false;
        seenImages.add(imageIdentity);
        return true;
      });
    });
    const availableSlides = productSlides.length > 0
      ? productSlides
      : featuredProducts.slice(0, 1).map((product, index) => ({
        id: `product-placeholder-${product.id || index}`,
        image: "",
        alt: product.name || "Featured product",
        name: product.name || "Featured product",
        product,
      }));
    return availableSlides;
  }, [featuredProducts]);
  const phoneHref = getPhoneHref(profile.phone_link || profile.phone);
  const textHref = getPhoneHref(profile.phone_link || profile.phone, "sms");
  const mapHref = getMapHref(profile);
  const qrUrl = profile.custom_qr_url.trim() || window.location.origin;

  useEffect(() => {
    if (loading || introPhase !== "done") return undefined;
    const root = revealRootRef.current;
    if (!root) return undefined;

    const revealItems = Array.from(root.querySelectorAll("[data-scrap-reveal]"));
    if (!revealItems.length) return undefined;

    if (
      !("IntersectionObserver" in window)
      || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      revealItems.forEach((item) => item.classList.add("scrapboard-revealed"));
      setMotionReady(false);
      return undefined;
    }

    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("scrapboard-revealed");
        currentObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });

    revealItems.forEach((item) => observer.observe(item));
    setMotionReady(true);
    return () => observer.disconnect();
  }, [categoryProducts.length, featuredSlides.length, introPhase, loading, payments.length, socials.length]);

  useEffect(() => {
    setActiveFeaturedSlide((index) => Math.min(index, Math.max(0, featuredSlides.length - 1)));
  }, [featuredSlides.length]);

  useEffect(() => {
    if (!focusActiveSlideRef.current) return;
    activeFeaturedButtonRef.current?.focus({ preventScroll: true });
    focusActiveSlideRef.current = false;
  }, [activeFeaturedSlide]);

  useEffect(() => {
    if (!swipeAnimation) return undefined;
    const timeout = window.setTimeout(() => setSwipeAnimation(null), 560);
    return () => window.clearTimeout(timeout);
  }, [swipeAnimation]);

  const moveFeaturedSlide = (direction, targetIndex = null) => {
    if (featuredSlides.length < 2 || swipeAnimation) return;
    const nextIndex = targetIndex === null
      ? (activeFeaturedSlide + direction + featuredSlides.length) % featuredSlides.length
      : targetIndex;
    setSwipeAnimation({ slide: featuredSlides[activeFeaturedSlide], direction });
    setActiveFeaturedSlide(nextIndex);
  };

  const selectFeaturedSlide = (index) => {
    const forwardDistance = (index - activeFeaturedSlide + featuredSlides.length) % featuredSlides.length;
    if (forwardDistance === 0) return;
    const direction = forwardDistance <= featuredSlides.length / 2 ? 1 : -1;
    moveFeaturedSlide(direction, index);
  };

  const handleFeaturedPointerDown = (event) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    swipeStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handleFeaturedPointerUp = (event) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) < 44 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    event.preventDefault();
    suppressFeaturedClickRef.current = true;
    window.setTimeout(() => { suppressFeaturedClickRef.current = false; }, 350);
    moveFeaturedSlide(deltaX < 0 ? 1 : -1);
  };

  const handleFeaturedKeyDown = (event) => {
    if (featuredSlides.length < 2 || swipeAnimation) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusActiveSlideRef.current = true;
      moveFeaturedSlide(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusActiveSlideRef.current = true;
      moveFeaturedSlide(-1);
    }
  };

  const openFeaturedSlide = (slide) => {
    if (suppressFeaturedClickRef.current) {
      suppressFeaturedClickRef.current = false;
      return;
    }
    if (slide.product) {
      setProductDialog(slide.product);
    }
  };

  const saveContact = () => {
    const blob = new Blob([createVCard(profile)], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(profile.name || profile.business || "contact").trim().replace(/[^\w-]+/g, "-")}.vcf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const installCard = async () => {
    const prompt = installPrompt || window.deferredInstallPrompt;
    const method = getInstallMethod({
      userAgent: navigator.userAgent || "",
      maxTouchPoints: navigator.maxTouchPoints || 0,
      isStandalone:
        window.matchMedia("(display-mode: standalone)").matches
        || navigator.standalone === true
        || window.__pwaInstalled === true,
      hasNativePrompt: Boolean(prompt),
    });
    const cardName = profile.business || profile.name || "This card";

    if (method === "installed") {
      setToast(`${cardName} is already installed.`);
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
          setToast(`${cardName} was added to your apps.`);
        } else {
          setToast("Installation was canceled.");
        }
      } catch (error) {
        console.error("Could not show the Scrapboard install prompt:", error);
        window.deferredInstallPrompt = null;
        setInstallPrompt(null);
        setInstallHelpOpen(true);
      }
      return;
    }

    setInstallHelpOpen(true);
  };

  const introReady = !loading && profileImageReady;
  const introScreen = introPhase === "done" ? null : (
    <div
      className={`scrapboard-intro${introPhase === "exiting" ? " is-exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Preparing your introduction"
    >
      <div className="scrapboard-intro-content">
        <div className="scrapboard-intro-card">
          <span className="scrapboard-intro-card-glow" aria-hidden="true" />
          <p className="scrapboard-intro-kicker" aria-hidden="true">DIGITAL PROFILE</p>
          <div className="scrapboard-intro-emblem" aria-hidden="true">
            <span className="scrapboard-intro-orbit scrapboard-intro-orbit-one" />
            <span className="scrapboard-intro-orbit scrapboard-intro-orbit-two" />
            <span className="scrapboard-intro-emblem-core">
              {profile.profile_image_url && failedProfileImageUrl !== profile.profile_image_url ? (
                <img
                  ref={introImageRef}
                  src={profile.profile_image_url}
                  alt=""
                  onLoad={() => setProfileImageLoadedUrl(profile.profile_image_url)}
                  onError={() => setFailedProfileImageUrl(profile.profile_image_url)}
                />
              ) : (
                <i className="fa-solid fa-user-tie" />
              )}
            </span>
            <span className="scrapboard-intro-contact-icon scrapboard-intro-contact-phone">
              <i className="fa-solid fa-phone" />
            </span>
            <span className="scrapboard-intro-contact-icon scrapboard-intro-contact-message">
              <i className="fa-solid fa-comment-dots" />
            </span>
            <span className="scrapboard-intro-contact-icon scrapboard-intro-contact-email">
              <i className="fa-solid fa-envelope" />
            </span>
            <span className="scrapboard-intro-contact-icon scrapboard-intro-contact-location">
              <i className="fa-solid fa-location-dot" />
            </span>
          </div>
          <div className="scrapboard-intro-copy">
            <span className="scrapboard-intro-business">
              <i className="fa-solid fa-id-card" aria-hidden="true" />
              {profile.business || "Digital business card"}
            </span>
            <h1 className="scrapboard-intro-name">{profile.name || "Your profile is getting ready"}</h1>
            {profile.role && <p className="scrapboard-intro-role">{profile.role}</p>}
          </div>
          <div
            className={`scrapboard-intro-loader${introReady ? " is-ready" : ""}`}
            aria-hidden="true"
          >
            <span />
          </div>
          <p className={`scrapboard-intro-caption${loadError ? " is-error" : ""}`}>
            <span className="scrapboard-intro-loading-dot" aria-hidden="true" />
            {loadError ? "Unable to load your card" : "Preparing your introduction"}
          </p>
          <span className="scrapboard-intro-card-shine" aria-hidden="true" />
        </div>
      </div>
    </div>
  );

  if (loadError) {
    return (
      <main className="scrapboard-page" data-card-theme={profile.theme_mode}>
        {introScreen}
        <p className="scrapboard-error" role="alert" aria-hidden={introPhase !== "done"}>{loadError}</p>
      </main>
    );
  }

  return (
    <main
      ref={revealRootRef}
      className={`scrapboard-page${motionReady ? " scrapboard-motion-ready" : ""}`}
      data-card-theme={profile.theme_mode}
    >
      {introScreen}
      <article
        ref={phoneRef}
        className="scrapboard-phone"
        aria-label={`${profile.business || "Business"} card`}
        aria-hidden={introPhase !== "done"}
      >
        <div className="scrapboard-status-bar" aria-hidden="true">
          <strong>9:41</strong>
          <span className="scrapboard-island" />
          <span className="scrapboard-status-icons">
            <i className="fa-solid fa-signal" />
            <i className="fa-solid fa-wifi" />
            <i className="fa-solid fa-battery-full" />
          </span>
        </div>

        <div className="scrapboard-content">
          <header className="scrapboard-profile-row" data-scrap-reveal>
            <div className="scrapboard-avatar">
              {profile.profile_image_url
                ? <img src={profile.profile_image_url} alt="" />
                : <span>{(profile.name || profile.business || "S").trim().slice(0, 1).toUpperCase()}</span>}
            </div>
            <div className="scrapboard-profile-copy">
              <small>{profile.role || profile.eyebrow || "Business card"}</small>
              <strong>{profile.name || profile.business || "Your name"}</strong>
            </div>
            <div className="scrapboard-header-actions">
              <button type="button" className="scrapboard-install" onClick={installCard}>
                <i className="fa-solid fa-download" aria-hidden="true" />
                <span>Install</span>
              </button>
            </div>
          </header>

          <section className="scrapboard-identity" data-scrap-reveal>
            <h1>{profile.business || profile.name || "Scrapboard"}</h1>
            {profile.description && <p className="scrapboard-description">{profile.description}</p>}
            <div className="scrapboard-identity-actions">
              <button type="button" className="scrapboard-save-contact" onClick={saveContact}>
                <i className="fa-regular fa-address-card" aria-hidden="true" />
                Save contact
              </button>
              <button type="button" className="scrapboard-qr-action" onClick={() => setQrOpen(true)}>
                <i className="fa-solid fa-qrcode" aria-hidden="true" />
                QR code
              </button>
            </div>
          </section>

          <div className="scrapboard-connect-row">
            {socials.length > 0 && (
              <section className="scrapboard-social-section" aria-label="Social media links" data-scrap-reveal>
                <a className="scrapboard-social-prompt" href="#scrapboard-socials">
                  Visit my Social Media Account
                </a>
                <nav className="scrapboard-socials" id="scrapboard-socials">
                  {socials.map((link, index) => {
                    const instagramIOSHref = link.icon?.includes("instagram")
                      ? getInstagramIOSHref(
                        link.destination.href,
                        navigator.userAgent || "",
                        navigator.maxTouchPoints || 0,
                      )
                      : "";
                    return (
                      <a
                        className={`scrapboard-social scrapboard-social--${getSocialClass(link.label)}`}
                        key={link.id || `${link.icon}-${index}`}
                        style={{ "--scrapboard-reveal-delay": `${Math.min(index, 6) * 55}ms` }}
                        href={instagramIOSHref || link.destination.href}
                        target={link.destination.external && !instagramIOSHref ? "_blank" : undefined}
                        rel={link.destination.external && !instagramIOSHref ? "noopener noreferrer" : undefined}
                      >
                        <span className="scrapboard-social-icon"><i className={link.icon || "fa-solid fa-globe"} aria-hidden="true" /></span>
                        <span>{link.label || "Link"}</span>
                      </a>
                    );
                  })}
                </nav>
              </section>
            )}

            {payments.length > 0 && (
              <div className="scrapboard-connect-sidebar">
                <section className="scrapboard-payments" aria-label="Payment options" data-scrap-reveal>
                  <p className="scrapboard-payment-title">Payment Options</p>
                  <div className="scrapboard-payment-list">
                    {payments.map((payment, index) => (
                      <button
                        type="button"
                        className="scrapboard-payment"
                        data-platform={String(payment.icon || "").toLowerCase()}
                        key={payment.id || `${payment.label}-${index}`}
                        style={{ "--scrapboard-reveal-delay": `${Math.min(index, 6) * 55}ms` }}
                        onClick={() => setPaymentDialog(payment)}
                      >
                        <span className="scrapboard-payment-brand-icon" aria-hidden="true">
                          <i className={getPaymentIcon(payment.icon)} />
                          {getPaymentPlatformLogoUrl(payment.icon) && (
                            <img
                              className="scrapboard-payment-logo"
                              src={getPaymentPlatformLogoUrl(payment.icon)}
                              alt=""
                              loading="lazy"
                              onError={(event) => event.currentTarget.remove()}
                            />
                          )}
                        </span>
                        <span>{payment.label || "Payment"}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {(profile.address || profile.email || phoneHref || mapHref) && (
              <section className="scrapboard-contact-details" aria-label="Contact details" data-scrap-reveal>
                {(profile.address || profile.email) && (
                  <div className="scrapboard-contact-column">
                    {profile.address && <p><i className="fa-solid fa-location-dot" aria-hidden="true" />{profile.address}</p>}
                    {profile.email && <a href={`mailto:${profile.email}`}><i className="fa-regular fa-envelope" aria-hidden="true" />{profile.email}</a>}
                  </div>
                )}
                {(phoneHref || mapHref) && (
                  <div className="scrapboard-contact-column scrapboard-contact-column--secondary">
                    {phoneHref && <a href={phoneHref}><i className="fa-solid fa-phone" aria-hidden="true" />{profile.phone}</a>}
                    {mapHref && <a href={mapHref} target="_blank" rel="noopener noreferrer"><i className="fa-solid fa-location-dot" aria-hidden="true" />Directions</a>}
                  </div>
                )}
              </section>
            )}
          </div>

          <div className={`scrapboard-catalog${hasVisibleFeaturedRates ? "" : " scrapboard-catalog--products-only"}`}>
            {hasVisibleFeaturedRates && (
              <section className="scrapboard-highlights" aria-labelledby="scrapboard-highlights-heading" data-scrap-reveal>
                <h2 id="scrapboard-highlights-heading" className="scrapboard-catalog-heading">Featured rates</h2>
                <div className="scrapboard-highlight-list">
                  <article className="scrapboard-highlight-card" aria-label="Swipeable featured rate cards">
                    <div
                      className="scrapboard-featured-stack"
                      role="region"
                      aria-label="Featured rates carousel. Swipe or use the arrow keys to browse."
                      tabIndex={0}
                      onPointerDown={handleFeaturedPointerDown}
                      onPointerUp={handleFeaturedPointerUp}
                      onPointerCancel={() => { swipeStartRef.current = null; }}
                      onKeyDown={handleFeaturedKeyDown}
                    >
                      {featuredSlides.map((slide, index) => {
                        const offset = (index - activeFeaturedSlide + featuredSlides.length) % featuredSlides.length;
                        const position = offset < 4 ? ["front", "back-one", "back-two", "back-three"][offset] : "hidden";
                        return (
                          <button
                            className={`scrapboard-carousel-slide scrapboard-carousel-slide--${position}`}
                            type="button"
                            key={slide.id}
                            ref={offset === 0 ? activeFeaturedButtonRef : null}
                            aria-label={`View ${slide.name}`}
                            aria-hidden={offset !== 0}
                            tabIndex={offset === 0 ? 0 : -1}
                            onClick={() => openFeaturedSlide(slide)}
                          >
                            {slide.image ? (
                              <img src={slide.image} alt={slide.alt} draggable="false" loading={offset > 1 ? "lazy" : "eager"} />
                            ) : (
                              <span className="scrap-product-image-empty">
                                <i className="fa-regular fa-image" aria-hidden="true" />
                                <span>Add a product image in Client Admin</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {swipeAnimation && (
                        <div
                          className={`scrapboard-carousel-exit scrapboard-carousel-exit--${swipeAnimation.direction > 0 ? "left" : "right"}`}
                          aria-hidden="true"
                          onAnimationEnd={() => setSwipeAnimation(null)}
                        >
                          {swipeAnimation.slide.image && <img src={swipeAnimation.slide.image} alt="" draggable="false" />}
                        </div>
                      )}
                      <span className="scrapboard-sr-only" aria-live="polite">
                        {featuredSlides[activeFeaturedSlide]
                          ? `Image ${activeFeaturedSlide + 1} of ${featuredSlides.length}: ${featuredSlides[activeFeaturedSlide].name}`
                          : ""}
                      </span>
                    </div>
                    {featuredSlides.length > 1 && (
                      <div className="scrapboard-carousel-controls">
                        <button type="button" className="scrapboard-carousel-arrow" aria-label="Previous featured image" onClick={() => moveFeaturedSlide(-1)}>
                          <i className="fa-solid fa-chevron-left" aria-hidden="true" />
                        </button>
                        <div className="scrapboard-carousel-indicators" role="group" aria-label="Choose a featured image">
                          {featuredSlides.map((slide, index) => (
                            <button
                              className={`scrapboard-carousel-indicator${index === activeFeaturedSlide ? " is-active" : ""}`}
                              type="button"
                              key={slide.id}
                              aria-label={`Show ${slide.name}`}
                              aria-pressed={index === activeFeaturedSlide}
                              onClick={() => selectFeaturedSlide(index)}
                            />
                          ))}
                        </div>
                        <button type="button" className="scrapboard-carousel-arrow" aria-label="Next featured image" onClick={() => moveFeaturedSlide(1)}>
                          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </article>
                </div>
              </section>
            )}

            <section className="scrapboard-products" aria-labelledby="scrapboard-products-heading">
              <div className="scrapboard-section-heading scrapboard-section-heading--plain" data-scrap-reveal>
                <h2 id="scrapboard-products-heading">{profile.description || "Products & services"}</h2>
              </div>
              {loading ? (
                <p className="scrapboard-empty">Loading products…</p>
              ) : categoryProducts.length > 0 ? (
                <div className="scrapboard-product-list">
                  {categoryProducts.map((product, index) => (
                    <article
                      className="scrapboard-product-card"
                      key={product.id || product.name}
                      data-scrap-reveal
                      style={{ "--scrapboard-reveal-delay": `${Math.min(index, 6) * 55}ms` }}
                    >
                      <button
                        className="scrapboard-product-tile"
                        type="button"
                        aria-label={`View ${product.name || "Product"} details`}
                        onClick={() => setProductDialog(product)}
                      >
                        {product.image_url ? (
                          <img src={product.image_url} alt="" loading="lazy" />
                        ) : (
                          <span className="scrapboard-product-tile-empty">
                            <i className="fa-regular fa-image" aria-hidden="true" />
                            Add a product image in Client Admin
                          </span>
                        )}
                        <span className="scrapboard-product-tile-overlay">
                          <strong>{product.name || "Product"}</strong>
                          {product.price && <span className="scrapboard-product-tile-price">{product.price}</span>}
                          {product.description && <small>{product.description}</small>}
                        </span>
                      </button>
                    </article>
                  ))}
                </div>
              ) : !featuredProducts.length ? (
                <p className="scrapboard-empty">
                  {loading ? "Loading products…" : "Products will appear here when they’re added in Client Admin."}
                </p>
              ) : (
                <p className="scrapboard-empty">Add non-featured products in Client Admin to build this list.</p>
              )}
            </section>
          </div>

        </div>

        <nav className="scrapboard-bottom-nav" aria-label="Quick contact actions" data-scrap-reveal>
          {phoneHref && <a className="scrapboard-nav-call" href={phoneHref}><i className="fa-solid fa-phone" aria-hidden="true" /><span>Call</span></a>}
          {textHref && <a className="scrapboard-nav-action" href={textHref} aria-label="Send a text message"><i className="fa-regular fa-comment-dots" aria-hidden="true" /></a>}
          {mapHref && <a className="scrapboard-nav-action" href={mapHref} target="_blank" rel="noopener noreferrer" aria-label="Open location"><i className="fa-solid fa-location-dot" aria-hidden="true" /></a>}
          {profile.email && <a className="scrapboard-nav-action" href={`mailto:${profile.email}`} aria-label="Send email"><i className="fa-regular fa-envelope" aria-hidden="true" /></a>}
        </nav>
        <span className="scrapboard-home-indicator" aria-hidden="true" />
      </article>

      {toast && <div className="scrapboard-toast" role="status">{toast}</div>}

      {qrOpen && (
        <div className="scrapboard-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setQrOpen(false)}>
          <section className="scrapboard-modal" role="dialog" aria-modal="true" aria-labelledby="scrapboard-qr-title">
            <button className="scrapboard-modal-close" type="button" onClick={() => setQrOpen(false)} aria-label="Close QR code"><i className="fa-solid fa-xmark" /></button>
            <h2 id="scrapboard-qr-title">Scan to open this card</h2>
            <QRCodeSVG value={qrUrl} size={208} level="H" includeMargin />
            <p>{qrUrl}</p>
            <button className="scrapboard-primary-button" type="button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(qrUrl);
                setToast("Card link copied.");
              } catch (error) {
                console.error("Could not copy the Scrapboard card link:", error);
                setToast("Could not copy the card link.");
              }
            }}>Copy link</button>
          </section>
        </div>
      )}

      {paymentDialog && (
        <div className="scrapboard-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPaymentDialog(null)}>
          <section className="scrapboard-modal" role="dialog" aria-modal="true" aria-labelledby="scrapboard-payment-title">
            <button className="scrapboard-modal-close" type="button" onClick={() => setPaymentDialog(null)} aria-label="Close payment QR"><i className="fa-solid fa-xmark" /></button>
            <h2 id="scrapboard-payment-title">{paymentDialog.label || "Payment QR"}</h2>
            <img className="scrapboard-payment-qr" src={paymentDialog.qr_image_url} alt={`${paymentDialog.label || "Payment"} QR code`} />
            {paymentDialog.payment_number?.trim() && (
              <div className="scrapboard-payment-number">
                <div className="scrapboard-payment-number-details">
                  <span>Account / phone number</span>
                  <strong>{paymentDialog.payment_number}</strong>
                </div>
                <button
                  className="scrapboard-payment-copy"
                  type="button"
                  onClick={copyPaymentNumber}
                  aria-label={`Copy ${paymentDialog.label || "payment"} account number`}
                >
                  <i className="fa-regular fa-copy" aria-hidden="true" />
                  Copy
                </button>
              </div>
            )}
            <button className="scrapboard-primary-button" type="button" onClick={downloadPaymentQr}>
              <i className="fa-solid fa-download" aria-hidden="true" />
              Download QR
            </button>
            {paymentDialog.payment_url && <a className="scrapboard-primary-button" href={paymentDialog.payment_url} target="_blank" rel="noopener noreferrer">Proceed to payment</a>}
          </section>
        </div>
      )}

      {productDialog && (
        <div className="scrapboard-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setProductDialog(null)}>
          <section className="scrapboard-modal scrapboard-product-modal" role="dialog" aria-modal="true" aria-labelledby="scrapboard-product-title">
            <button className="scrapboard-modal-close" type="button" onClick={() => setProductDialog(null)} aria-label="Close product details"><i className="fa-solid fa-xmark" /></button>
            <h2 id="scrapboard-product-title">{productDialog.name || "Product details"}</h2>
            {productDialog.image_url && <img className="scrapboard-product-modal-image" src={productDialog.image_url} alt={productDialog.alt || productDialog.name || "Product"} />}
            {productDialog.price && <strong className="scrapboard-product-modal-price">{productDialog.price}</strong>}
            {productDialog.description && <p>{productDialog.description}</p>}
            {productDialog.gallery.map((image, index) => <img className="scrapboard-product-modal-image" key={`${image}-${index}`} src={image} alt={`${productDialog.name || "Product"} gallery ${index + 1}`} loading="lazy" />)}
            {profile.email && <a className="scrapboard-primary-button" href={`mailto:${profile.email}?subject=${encodeURIComponent(`Product inquiry: ${productDialog.name || "Product"}`)}`}>Ask about this product</a>}
          </section>
        </div>
      )}

      {installHelpOpen && (
        <div className="scrapboard-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setInstallHelpOpen(false)}>
          <section className="scrapboard-modal" role="dialog" aria-modal="true" aria-labelledby="scrapboard-install-title">
            <button className="scrapboard-modal-close" type="button" onClick={() => setInstallHelpOpen(false)} aria-label="Close install help"><i className="fa-solid fa-xmark" /></button>
            <h2 id="scrapboard-install-title">Install {profile.business || profile.name || "this card"}</h2>
            <p>{getInstallHelpMessage()}</p>
          </section>
        </div>
      )}
    </main>
  );
}
