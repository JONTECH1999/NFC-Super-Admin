import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getImageFocalInfo } from "../../lib/imageFocalPoint";
import {
  getGoogleReviewUrl,
  getInstagramIOSHref,
  openSocialAppFirst,
  resolveCustomLinkDestination,
} from "../../lib/customLink";
import { productsTable, profilesTable, siteId, supabase, supabaseUrl } from "../../lib/supabase";
import { applyFavicon, applyInstalledAppName, applySiteTitle } from "../../lib/siteSettings";
import {
  cacheOfflineCardImages,
  canUseOfflineCard,
  getOfflineSiteCacheKeys,
  readOfflineCache,
} from "../../lib/offlineCardCache";
import { getPaymentPlatformFallbackIcon } from "../../shared/paymentPlatforms";
import "./luna.css";

import bankingConcept from "../../assets/luna-portfolio/concept-banking.svg";
import commerceConcept from "../../assets/luna-portfolio/concept-commerce.svg";
import dashboardConcept from "../../assets/luna-portfolio/concept-dashboard.svg";
import editorialConcept from "../../assets/luna-portfolio/concept-editorial.svg";
import wellnessConcept from "../../assets/luna-portfolio/concept-wellness.svg";

const portfolioConcepts = [
  {
    image: bankingConcept,
    alt: "Sample mobile banking interface concept in ivory and deep green",
    kicker: "Concept 01",
    title: "Calm banking",
  },
  {
    image: wellnessConcept,
    alt: "Sample wellness app interface concept with a soft sage palette",
    kicker: "Concept 02",
    title: "Daily wellness",
  },
  {
    image: editorialConcept,
    alt: "Sample editorial product packaging concept in warm neutral tones",
    kicker: "Concept 03",
    title: "Atelier essentials",
  },
  {
    image: dashboardConcept,
    alt: "Sample analytics dashboard interface concept with refined green and gold details",
    kicker: "Concept 04",
    title: "Thoughtful insights",
  },
  {
    image: commerceConcept,
    alt: "Sample boutique commerce website concept in ivory, sage, and champagne gold",
    kicker: "Concept 05",
    title: "Modern storefront",
  },
];

function normalizeProfile(row) {
  let customLinks = row?.custom_links || [];
  if (typeof customLinks === "string") {
    try {
      customLinks = JSON.parse(customLinks);
    } catch (error) {
      console.error("Could not parse Luna social and payment links:", error);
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
    custom_qr_url: row?.custom_qr_url || "",
    custom_links: Array.isArray(customLinks) ? customLinks : [],
  };
}

function getPhoneHref(value, protocol = "tel") {
  const phone = String(value || "")
    .replace(/^(?:tel|sms):/i, "")
    .replace(/[^\d+]/g, "");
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

function getPaymentIcon(platform) {
  const normalizedPlatform = String(platform || "").toLowerCase();
  if (normalizedPlatform === "gcash") return "fa-solid fa-g";
  if (normalizedPlatform === "maya" || normalizedPlatform === "maya-bank") return "fa-solid fa-m";
  if (normalizedPlatform === "bdo") return "fa-solid fa-gift";
  return getPaymentPlatformFallbackIcon(platform);
}

function formatAudioTime(value) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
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
  if (profile.address) lines.push(`ADR;TYPE=WORK:;;${escapeVCardText(profile.address)}`);
  lines.push(`URL:${escapeVCardText(window.location.href)}`, "END:VCARD");
  return `${lines.join("\r\n")}\r\n`;
}

function LunaProductCard({ product, email, compact = false }) {
  const name = String(product.name || "Product");
  const orderSubject = encodeURIComponent(`Order inquiry: ${name}`);

  return (
    <article className={`luna-product-card${compact ? " luna-product-card--compact" : ""}`}>
      {product.image_url ? (
        <img
          className="luna-product-image"
          src={product.image_url}
          alt={name}
          loading="lazy"
          decoding="async"
          style={{ objectPosition: getImageFocalInfo(product.image_url).objectPosition }}
        />
      ) : (
        <div className="luna-product-image luna-product-image--empty" aria-hidden="true">
          <span>{name.trim().charAt(0).toUpperCase()}</span>
        </div>
      )}
      <div className="luna-product-copy">
        <h3>{name}</h3>
        {product.price && <p className="luna-product-price">{product.price}</p>}
        {!compact && product.description && <p className="luna-product-description">{product.description}</p>}
        {!compact && email && (
          <a className="luna-product-order" href={`mailto:${email}?subject=${orderSubject}`}>
            Email to order
          </a>
        )}
      </div>
    </article>
  );
}

function LunaShop({ profile, products, error, loading }) {
  const backHref = `/${window.location.search}`;

  return (
    <main className="luna-page luna-shop-page">
      <section className="luna-shop">
        <a className="luna-shop-back" href={backHref}>Back to business card</a>
        <header className="luna-shop-header">
          <p>{profile.business || profile.name || "Our"} products and services</p>
          <h1>Products &amp; Services</h1>
          <span>Explore the collection and email to ask about an order.</span>
        </header>
        {loading ? (
          <p className="luna-shop-message" role="status">Loading products…</p>
        ) : error ? (
          <p className="luna-shop-message" role="alert">{error}</p>
        ) : products.length > 0 ? (
          <div className="luna-shop-grid">
            {products.map((product, index) => (
              <LunaProductCard
                key={product.id || `${product.name}-${index}`}
                product={product}
                email={profile.email}
              />
            ))}
          </div>
        ) : (
          <p className="luna-shop-message">No products are available right now.</p>
        )}
      </section>
    </main>
  );
}

function Luna() {
  const offlineCacheKeys = getOfflineSiteCacheKeys(siteId, supabaseUrl);
  const [profile, setProfile] = useState(() => normalizeProfile(readOfflineCache(offlineCacheKeys.profile, null)));
  const [products, setProducts] = useState(() => {
    const cachedProducts = readOfflineCache(offlineCacheKeys.products, []);
    return Array.isArray(cachedProducts) ? cachedProducts : [];
  });
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [paymentDialog, setPaymentDialog] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(() => window.deferredInstallPrompt || null);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicAutoplayBlocked, setMusicAutoplayBlocked] = useState(false);
  const [musicCurrentTime, setMusicCurrentTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicError, setMusicError] = useState("");
  const musicAudioRef = useRef(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const isShopPage = window.location.pathname.replace(/\/+$/, "") === "/shop";

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        if (canUseOfflineCard(profileRef.current)) return;
        const { data, error } = await supabase
          .from(profilesTable)
          .select("*")
          .eq("site_id", siteId)
          .maybeSingle();
        if (error) throw error;
        if (active) {
          const nextProfile = normalizeProfile(data);
          setProfile(nextProfile);
          try {
            localStorage.setItem(offlineCacheKeys.profile, JSON.stringify(nextProfile));
          } catch (cacheError) {
            console.warn("Unable to cache Luna profile:", cacheError);
          }
        }
      } catch (error) {
        console.error("Could not load Luna theme profile:", error);
        if (active && !canUseOfflineCard(profileRef.current)) {
          setLoadError("We couldn’t load this profile right now. Please try again later.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    async function loadProducts() {
      try {
        if (canUseOfflineCard(profileRef.current)) return;
        const { data, error } = await supabase
          .from(productsTable)
          .select("*")
          .eq("site_id", siteId)
          .order("sort_order");
        if (error) throw error;
        if (active) {
          const nextProducts = data || [];
          setProducts(nextProducts);
          try {
            localStorage.setItem(offlineCacheKeys.products, JSON.stringify(nextProducts));
          } catch (cacheError) {
            console.warn("Unable to cache Luna products:", cacheError);
          }
        }
      } catch (error) {
        console.error("Could not load Luna products:", error);
        if (active && !canUseOfflineCard(profileRef.current)) {
          setProductsError("Products are temporarily unavailable.");
        }
      } finally {
        if (active) setProductsLoading(false);
      }
    }

    loadProfile();
    loadProducts();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    cacheOfflineCardImages(profile, products);
  }, [profile, products]);

  useEffect(() => {
    if (profile.site_title) applySiteTitle(profile.site_title, false);
    if (profile.site_icon_url) applyFavicon(profile.site_icon_url);
    applyInstalledAppName(profile.site_title || profile.app_name || profile.business);
  }, [profile.app_name, profile.business, profile.site_icon_url, profile.site_title]);

  useEffect(() => {
    const handleInstallAvailable = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      window.deferredInstallPrompt = null;
    };
    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const musicTrack = useMemo(() => profile.custom_links.find((link) => {
    if (link?.type !== "music" || typeof link.url !== "string") return false;
    try {
      return ["http:", "https:"].includes(new URL(link.url).protocol);
    } catch {
      return false;
    }
  }) || null, [profile.custom_links]);
  const featuredProducts = products.filter((product) => product.is_featured !== false);

  useEffect(() => {
    const audio = musicAudioRef.current;
    setMusicPlaying(false);
    setMusicCurrentTime(0);
    setMusicDuration(0);
    setMusicAutoplayBlocked(false);
    setMusicError("");
    if (!audio || !musicTrack?.url) return undefined;
    let active = true;
    const updateTime = () => setMusicCurrentTime(audio.currentTime || 0);
    const updateDuration = () => setMusicDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const handlePlay = () => {
      setMusicPlaying(true);
      setMusicAutoplayBlocked(false);
      setMusicError("");
    };
    const handlePause = () => setMusicPlaying(false);
    const handleError = () => {
      setMusicPlaying(false);
      setMusicError("This track could not be played. Try another audio format.");
    };

    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("loadedmetadata", updateDuration);
    audio.addEventListener("durationchange", updateDuration);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handlePause);
    audio.addEventListener("error", handleError);
    audio.load();

    const attempt = audio.play();
    if (attempt?.catch) {
      attempt.catch((error) => {
        if (!active) return;
        if (error?.name === "NotAllowedError") {
          setMusicAutoplayBlocked(true);
          return;
        }
        setMusicError("This track could not be started. Please press Play to try again.");
      });
    }

    return () => {
      active = false;
      audio.pause();
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("loadedmetadata", updateDuration);
      audio.removeEventListener("durationchange", updateDuration);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handlePause);
      audio.removeEventListener("error", handleError);
    };
  }, [musicTrack?.url]);

  useEffect(() => {
    if (loading || !("IntersectionObserver" in window)) return undefined;
    const targets = document.querySelectorAll(
      ".luna-bio, .luna-music-player, .luna-profile-actions, .luna-review-install, .luna-contact-details, .luna-portfolio-item, .luna-profile-sections > .luna-glass-panel",
    );
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          currentObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });
    targets.forEach((target) => {
      target.classList.add("luna-scroll-reveal");
      observer.observe(target);
    });
    return () => observer.disconnect();
  }, [loading]);

  const socials = useMemo(() => {
    const links = profile.custom_links
      .filter((link) => link && link.type !== "payment" && link.type !== "music" && link.type !== "google_review")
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
  const phoneHref = getPhoneHref(profile.phone_link || profile.phone);
  const textHref = getPhoneHref(profile.phone_link || profile.phone, "sms");
  const mapHref = getMapHref(profile);
  const qrUrl = profile.custom_qr_url.trim() || window.location.href;
  const googleReviewUrl = getGoogleReviewUrl(profile.custom_links);
  const hasContactDetails = Boolean(profile.address || profile.email || phoneHref || mapHref);
  const hasQuickActions = Boolean(phoneHref || textHref || mapHref || profile.email);
  const displayName = profile.name || profile.business || "Your name";
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const role = profile.role || profile.eyebrow || (profile.business !== displayName ? profile.business : "");
  const profileImage = getImageFocalInfo(profile.profile_image_url);

  const toggleMusic = async () => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
      setMusicError("");
    } catch (error) {
      if (error?.name === "NotAllowedError") {
        setMusicAutoplayBlocked(true);
        setMusicError("Tap Play again to listen to this track.");
        return;
      }
      console.error("Could not play the Luna featured track:", error);
      setMusicError("This track could not be played. Try another audio format.");
    }
  };

  const seekMusic = (event) => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    audio.currentTime = Number(event.target.value);
    setMusicCurrentTime(audio.currentTime);
  };

  const skipMusic = (seconds) => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : Number.POSITIVE_INFINITY;
    audio.currentTime = Math.max(0, Math.min(duration, audio.currentTime + seconds));
    setMusicCurrentTime(audio.currentTime);
  };

  const saveContact = () => {
    try {
      const contactUrl = URL.createObjectURL(new Blob([createVCard(profile)], {
        type: "text/vcard;charset=utf-8",
      }));
      const anchor = document.createElement("a");
      anchor.href = contactUrl;
      anchor.download = `${(profile.name || profile.business || "contact").trim().replace(/[^\w-]+/g, "-")}.vcf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(contactUrl), 1000);
      setToast("Contact file downloaded.");
    } catch (error) {
      console.error("Could not create the Luna contact file:", error);
      setToast("Could not create the contact file. Please try again.");
    }
  };

  const installCard = async () => {
    const prompt = installPrompt || window.deferredInstallPrompt;
    if (!prompt) {
      setInstallHelpOpen(true);
      return;
    }
    try {
      await prompt.prompt();
      await prompt.userChoice;
      setInstallPrompt(null);
      window.deferredInstallPrompt = null;
    } catch (error) {
      console.error("Could not show the Luna install prompt:", error);
      setInstallHelpOpen(true);
    }
  };

  if (loading) {
    return <main className="luna-page"><p className="luna-loading">Loading profile…</p></main>;
  }
  if (loadError) {
    return <main className="luna-page"><p className="luna-error" role="alert">{loadError}</p></main>;
  }
  if (isShopPage) {
    return <LunaShop profile={profile} products={products} error={productsError} loading={productsLoading} />;
  }

  return (
    <main className="luna-page">
      <article className="luna-card" aria-label={`${displayName} profile`}>
        <section className="luna-hero" aria-label="Profile portrait">
          <div className="luna-hero-frame">
            {profileImage.cleanUrl ? (
              <img
                src={profileImage.cleanUrl}
                alt={`${displayName} profile portrait`}
                style={{ objectPosition: profileImage.objectPosition }}
              />
            ) : (
              <div className="luna-hero-fallback" aria-hidden="true">
                <span>{initials}</span>
              </div>
            )}
          </div>
          <div className="luna-hero-identity">
            <div className="luna-name-line">
              <h1>{displayName}</h1>
              <span className="luna-verified" aria-label="Verified">✓</span>
            </div>
            {role && <p className="luna-role">{role}</p>}
          </div>
          <svg className="luna-hero-sweep-line" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            <path d="M 0 .8 C .03 .78 .08 .76 .2 .76 C .38 .76 .7 .9 1 .98" />
          </svg>
        </section>

        <section className="luna-content">
          {profile.description && <p className="luna-bio">{profile.description}</p>}

          <section
            className={`luna-music-player${musicPlaying ? " is-playing" : ""}${musicTrack ? "" : " is-empty"}`}
            aria-label="Featured music player"
          >
            {musicTrack && <audio ref={musicAudioRef} src={musicTrack.url} preload="metadata" />}
            <div className="luna-music-art" aria-hidden="true">
              <span className="luna-music-disc"><span className="luna-music-disc-label" /></span>
            </div>
            <div className="luna-music-details">
              <strong className="luna-music-title">{musicTrack?.label || "Favorite song"}</strong>
              <span className="luna-music-soundtrack">Luna soundtrack</span>
              <span className="luna-music-status" aria-live="polite">
                {!musicTrack
                  ? "A little music is on the way"
                  : musicError || (musicAutoplayBlocked ? "Tap Play to listen" : musicPlaying ? "Now playing" : "A little music while you browse")}
              </span>
            </div>
            <div className="luna-music-controls" aria-label="Music controls">
              <div className="luna-music-mini-progress">
                <span>{formatAudioTime(musicCurrentTime)}</span>
                <input
                  type="range"
                  min="0"
                  max={musicDuration || 0}
                  step="1"
                  value={Math.min(musicCurrentTime, musicDuration || 0)}
                  onChange={seekMusic}
                  disabled={!musicDuration}
                  aria-label="Seek through favorite song"
                />
                <span>{musicDuration ? `-${formatAudioTime(musicDuration - musicCurrentTime)}` : "--:--"}</span>
              </div>
              <div className="luna-music-control-buttons">
                <button type="button" className="luna-music-skip" onClick={() => skipMusic(-10)} disabled={!musicTrack} aria-label="Go back 10 seconds">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5v14l-8-7zM21 5v14l-8-7z" /></svg>
                </button>
                <button
                  type="button"
                  className="luna-music-toggle"
                  onClick={toggleMusic}
                  disabled={!musicTrack}
                  aria-label={musicPlaying ? "Pause favorite song" : musicTrack ? "Play favorite song" : "Favorite song not added yet"}
                >
                  {musicPlaying
                    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>
                    : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z" /></svg>}
                </button>
                <button type="button" className="luna-music-skip" onClick={() => skipMusic(10)} disabled={!musicTrack} aria-label="Skip forward 10 seconds">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5v14l8-7zM3 5v14l8-7z" /></svg>
                </button>
              </div>
            </div>
          </section>

          <nav className="luna-profile-actions" aria-label="Profile tools">
            <button className="luna-profile-action luna-profile-action--primary" type="button" onClick={saveContact}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="9" r="2.5" /><path d="M8 16c.9-1.4 2.2-2 4-2s3.1.6 4 2" /></svg>
              <span>Save contact</span>
            </button>
            <button className="luna-profile-action" type="button" onClick={() => setQrOpen(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M7 7h4v4H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h2v2h-2zM18 17v3M17 18h4" /></svg>
              <span>QR code</span>
            </button>
            {googleReviewUrl && (
              <a
                className="luna-profile-action luna-profile-action--review"
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Rate us on Google"
              >
                <span className="luna-review-stars" aria-hidden="true">★★★★★</span>
                <span>Rate us on Google</span>
              </a>
            )}
          </nav>
          <button className="luna-profile-action luna-review-install" type="button" onClick={installCard}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></svg>
            <span>Install</span>
          </button>

          {hasContactDetails && <address className="luna-contact-details" aria-label="Contact details">
            {profile.address && mapHref && (
              <a className="luna-contact-detail" href={mapHref} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>
                <span>{profile.address}</span>
              </a>
            )}
            {profile.email && (
              <a className="luna-contact-detail" href={`mailto:${profile.email}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
                <span>{profile.email}</span>
              </a>
            )}
            {phoneHref && (
              <a className="luna-contact-detail" href={phoneHref}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h3l2 5-2 1.5a15 15 0 0 0 5.5 5.5L17 13l5 2v3c0 .6-.4 1-1 1C12 19 5 12 5 4c0-.6.4-1 1-1Z" /></svg>
                <span>{profile.phone || profile.phone_link.replace(/^(tel:)/i, "")}</span>
              </a>
            )}
          </address>}

          {(socials.length > 0 || payments.length > 0) && (
            <div className="luna-profile-sections">
              {socials.length > 0 && (
                <section className="luna-glass-panel" aria-labelledby="luna-social-heading">
                  <h2 className="luna-panel-heading" id="luna-social-heading">Find me online</h2>
                  <div className="luna-social-grid">
                    {socials.map((link, index) => {
                      const instagramIOSHref = getInstagramIOSHref(
                        link.destination.href,
                        navigator.userAgent || "",
                        navigator.maxTouchPoints || 0,
                      );
                      return (
                        <a
                          className={`luna-social-item luna-social-item--${getSocialClass(link.label)}`}
                          key={link.id || `${link.icon}-${index}`}
                          href={instagramIOSHref || link.destination.href}
                          onClick={(event) => openSocialAppFirst(event, link.destination.href)}
                          target={link.destination.external && !instagramIOSHref ? "_blank" : undefined}
                          rel={link.destination.external && !instagramIOSHref ? "noopener noreferrer" : undefined}
                        >
                          <span className="luna-social-icon" aria-hidden="true">
                            <i className={link.icon || "fa-solid fa-globe"} />
                          </span>
                          <span className="luna-social-name">{link.label || "Link"}</span>
                        </a>
                      );
                    })}
                  </div>
                </section>
              )}
              {payments.length > 0 && (
                <section className="luna-glass-panel" aria-labelledby="luna-payment-heading">
                  <h2 className="luna-panel-heading" id="luna-payment-heading">Payment options</h2>
                  <div className="luna-payment-grid">
                    {payments.map((payment, index) => (
                      <button
                        className="luna-payment-method"
                        type="button"
                        key={payment.id || `${payment.label}-${index}`}
                        onClick={() => setPaymentDialog(payment)}
                      >
                        <span className={`luna-payment-brand luna-payment-brand--${String(payment.icon || "other").toLowerCase()}`} aria-hidden="true">
                          <i className={getPaymentIcon(payment.icon)} />
                        </span>
                        <span className="luna-payment-name">{payment.label || "Payment"}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {products.length > 0 && (
            <section className="luna-featured-products" aria-labelledby="luna-products-heading">
              <div className="luna-products-heading">
                <h2 className="luna-panel-heading" id="luna-products-heading">
                  {featuredProducts.length > 0 ? "Featured products" : "Products & services"}
                </h2>
                <a className="luna-shop-link" href={`/shop${window.location.search}`}>
                  {featuredProducts.length > 0 ? "Browse all" : "Visit shop"}
                </a>
              </div>
              {featuredProducts.length > 0
                ? (
                  <div className="luna-featured-grid">
                    {featuredProducts.slice(0, 4).map((product, index) => (
                      <LunaProductCard
                        key={product.id || `${product.name}-${index}`}
                        product={product}
                        compact
                      />
                    ))}
                  </div>
                )
                : <p className="luna-shop-message">Explore the products and services available in our shop.</p>}
            </section>
          )}

          <section className="luna-portfolio-gallery" aria-labelledby="luna-portfolio-heading">
            <h2 className="luna-panel-heading" id="luna-portfolio-heading">Portfolio concepts</h2>
            <div className="luna-portfolio-grid">
              {portfolioConcepts.map((concept) => (
                <figure className="luna-portfolio-item" key={concept.kicker}>
                  <img src={concept.image} alt={concept.alt} loading="lazy" decoding="async" />
                  <figcaption>
                    <span className="luna-portfolio-kicker">{concept.kicker}</span>
                    <strong className="luna-portfolio-title">{concept.title}</strong>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        </section>

        {hasQuickActions && (
          <nav className="luna-footer" aria-label="Contact actions">
            <div className="luna-quick-actions">
            {phoneHref && (
              <a className="luna-quick-action luna-quick-action--call" href={phoneHref} aria-label={`Call ${profile.phone || displayName}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3l2 5-2 1.5a15 15 0 0 0 5.5 5.5L15 14l5 2v3c0 .6-.4 1-1 1C10.7 20 4 13.3 4 5c0-.6.4-1 1-1Z" /></svg>
                <span>Call</span>
              </a>
            )}
            {textHref && (
              <a className="luna-quick-action" href={textHref} aria-label="Send a text message">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.8 8.8 0 0 1-3.5-.7L4 20l1.2-3.6A7 7 0 0 1 4 12c0-4.1 3.6-7.5 8-7.5s8 3.1 8 7Z" /><path d="M8 12h.01M12 12h.01M16 12h.01" /></svg>
                <span className="luna-sr-only">Message</span>
              </a>
            )}
            {mapHref && (
              <a className="luna-quick-action" href={mapHref} target="_blank" rel="noopener noreferrer" aria-label="Open location">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></svg>
                <span className="luna-sr-only">Location</span>
              </a>
            )}
            {profile.email && (
              <a className="luna-quick-action" href={`mailto:${profile.email}`} aria-label={`Email ${profile.email}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></svg>
                <span className="luna-sr-only">Email</span>
              </a>
            )}
            </div>
          </nav>
        )}
      </article>

      {toast && <div className="luna-toast" role="status">{toast}</div>}

      {qrOpen && (
        <div className="luna-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setQrOpen(false)}>
          <section className="luna-modal" role="dialog" aria-modal="true" aria-labelledby="luna-qr-title">
            <button className="luna-modal-close" type="button" onClick={() => setQrOpen(false)} aria-label="Close QR code">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="luna-qr-title">Scan to open this card</h2>
            <QRCodeSVG value={qrUrl} size={208} level="H" includeMargin />
            <p>{qrUrl}</p>
            <button className="luna-modal-primary" type="button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(qrUrl);
                setToast("Card link copied.");
              } catch (error) {
                console.error("Could not copy the Luna card link:", error);
                setToast("Could not copy the card link.");
              }
            }}>Copy link</button>
          </section>
        </div>
      )}

      {paymentDialog && (
        <div className="luna-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPaymentDialog(null)}>
          <section className="luna-modal" role="dialog" aria-modal="true" aria-labelledby="luna-payment-title">
            <button className="luna-modal-close" type="button" onClick={() => setPaymentDialog(null)} aria-label="Close payment QR">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="luna-payment-title">{paymentDialog.label || "Payment QR"}</h2>
            <img className="luna-payment-qr" src={paymentDialog.qr_image_url} alt={`${paymentDialog.label || "Payment"} QR code`} />
            {paymentDialog.payment_url && (
              <a className="luna-modal-primary" href={paymentDialog.payment_url} target="_blank" rel="noopener noreferrer">
                Proceed to payment
              </a>
            )}
          </section>
        </div>
      )}

      {installHelpOpen && (
        <div className="luna-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setInstallHelpOpen(false)}>
          <section className="luna-modal" role="dialog" aria-modal="true" aria-labelledby="luna-install-title">
            <button className="luna-modal-close" type="button" onClick={() => setInstallHelpOpen(false)} aria-label="Close install help">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            <h2 id="luna-install-title">Install this card</h2>
            <p>Use your browser’s menu and choose <strong>Add to Home Screen</strong> or <strong>Install app</strong>.</p>
          </section>
        </div>
      )}

      <svg className="luna-shape-definitions" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="luna-hero-gold-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#a8864e" />
            <stop offset=".48" stopColor="#e4d1a5" />
            <stop offset="1" stopColor="#a8864e" />
          </linearGradient>
          <clipPath id="luna-swept-photo-clip" clipPathUnits="objectBoundingBox">
            <path d="M 0 0 H 1 V .98 C .7 .9 .38 .76 .2 .76 C .08 .76 .03 .78 0 .8 Z" />
          </clipPath>
        </defs>
      </svg>
    </main>
  );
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

export default Luna;
