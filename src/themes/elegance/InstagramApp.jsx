import { useEffect, useMemo, useRef, useState } from "react";
import {
  scrapBoardPhotos,
  scrapBoardProducts as products,
  shopBannerImages,
} from "../../shared/scrapBoardProducts.js";
import {
  getInstagramIOSHref,
  isPhoneActionIcon,
  resolveCustomLinkDestination,
} from "../../lib/customLink.js";

const photos = {
  you: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=85",
  juliana: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=85",
  ocean: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=300&q=85",
  david: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=300&q=85",
  letche: "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?auto=format&fit=crop&w=300&q=85",
  portrait: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=85",
  scene: "https://images.unsplash.com/photo-1513889961551-628c1e5e2ee9?auto=format&fit=crop&w=1200&q=85",
  coffee: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=85",
  mountain: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1000&q=85",
  food: "https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?auto=format&fit=crop&w=1000&q=85",
  flowers: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=1000&q=85",
  architecture: "https://images.unsplash.com/photo-1511818966892-d7d671e672a2?auto=format&fit=crop&w=1000&q=85",
  beach: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&q=85",
  travel: "https://images.unsplash.com/photo-1530789253388-582c481c54b0?auto=format&fit=crop&w=1000&q=85",
};

function ProfileAvatar({ profile }) {
  if (!profile.profile_image_url) return null;
  return <img src={profile.profile_image_url} alt="" />;
}

function buildContactActions(profile) {
  const phone = getProfilePhoneNumber(profile);
  const address = String(profile.address || "").trim();
  const location = String(profile.address_link || "").trim()
    || (/^https?:\/\//i.test(address)
      ? address
      : address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
        : "");
  const mapDestination = resolveCustomLinkDestination({ url: location });
  const actions = [];

  if (phone) {
    actions.push({ label: "Text", icon: "message", href: `sms:${phone}` });
    actions.push({ label: "Call", icon: "phone", href: `tel:${phone}` });
  }
  if (profile.email) {
    actions.push({ label: "Email", icon: "email", href: `mailto:${profile.email}` });
  }
  if (mapDestination.href) {
    actions.push({
      label: "Location",
      icon: "location",
      href: mapDestination.href,
      external: mapDestination.external,
    });
  }
  return actions;
}

function getProfilePhoneNumber(profile) {
  return String(profile.phoneLink || profile.phone || "")
    .replace(/^(?:tel|sms):/i, "")
    .split("?")[0]
    .replace(/[^\d+]/g, "");
}

function getSocialIconName(label, icon, url) {
  const value = `${label || ""} ${icon || ""} ${url || ""}`.toLowerCase();
  if (value.includes("messenger")) return "messenger";
  if (value.includes("facebook") || value.includes("fb.")) return "facebook";
  if (value.includes("youtube")) return "youtube";
  if (value.includes("instagram")) return "instagram";
  if (value.includes("tiktok")) return "tiktok";
  if (value.includes("whatsapp")) return "whatsapp";
  if (value.includes("linkedin")) return "linkedin";
  if (value.includes("telegram")) return "telegram";
  if (value.includes("twitter") || value.includes("x.com")) return "x";
  if (value.includes("shopee")) return "shopee";
  if (value.includes("lazada")) return "lazada";
  if (value.includes("viber")) return "viber";
  return "website";
}

function buildProfileSocialLinks(profile) {
  const links = [];
  const addLink = (label, url, icon = "") => {
    if (!url) return;
    const destination = resolveCustomLinkDestination({ url });
    if (!destination.href || links.some((item) => item.href === destination.href)) return;
    links.push({
      label,
      href: destination.href,
      external: destination.external,
      icon: getSocialIconName(label, icon, url),
    });
  };

  addLink("Facebook", profile.facebook, "facebook");
  addLink("YouTube", profile.youtube, "youtube");
  (Array.isArray(profile.custom_links) ? profile.custom_links : [])
    .filter((link) => link && link.type !== "payment" && !isPhoneActionIcon(link.icon))
    .forEach((link) => addLink(link.label || "Website", link.url, link.icon));
  return links;
}

const suggestedPeople = [
  { name: "julliana3335", image: photos.juliana, note: "Followed by let_che" },
  { name: "wander.well", image: photos.mountain, note: "Suggested for you" },
  { name: "daily.bloom", image: photos.flowers, note: "New to Instagram" },
  { name: "d_a_f14", image: photos.david, note: "Followed by 2 others" },
];

const initialPosts = [
  {
    id: 1,
    username: "let_che",
    avatar: photos.letche,
    image: photos.scene,
    caption: "little moments, big memories 📸 #weekendmood",
    likes: 2480,
    comments: ["This is such a vibe ✨", "Where was this taken?"],
    location: "Manila, Philippines",
    audio: "Maki · kahel na langit",
    camera: true,
  },
  {
    id: 2,
    username: "julliana3335",
    avatar: photos.juliana,
    image: photos.coffee,
    caption: "Slow mornings and a little coffee ☕",
    likes: 816,
    comments: ["Need this kind of morning."],
    location: "Good Days Cafe",
  },
  {
    id: 3,
    username: "wander.well",
    avatar: photos.mountain,
    image: photos.mountain,
    caption: "Taking the long way home. 🏔️",
    likes: 1204,
    comments: ["Adding this to my list!"],
    location: "Dolomites, Italy",
  },
  {
    id: 4,
    username: "daily.bloom",
    avatar: photos.flowers,
    image: photos.flowers,
    caption: "A little color for your feed 🌷",
    likes: 539,
    comments: [],
    location: "Sunday Market",
  },
];

const explorePhotos = [
  photos.food, photos.architecture, photos.beach, photos.portrait, photos.mountain,
  photos.flowers, photos.travel, photos.coffee, photos.scene, photos.ocean,
  photos.juliana, photos.david,
];

function Icon({ name, size = 24, filled = false, ...props }) {
  const shared = {
    width: size, height: size, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round",
    strokeLinejoin: "round", "aria-hidden": true, ...props,
  };
  switch (name) {
    case "home": return <svg {...shared} fill={filled ? "currentColor" : "none"}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></svg>;
    case "search": return <svg {...shared}><circle cx="10.8" cy="10.8" r="7.3" /><path d="m16.2 16.2 4.3 4.3" /></svg>;
    case "explore": return <svg {...shared}><rect x="3" y="3" width="18" height="18" rx="5" /><path d="m15.6 8.4-2.2 5-5 2.2 2.2-5z" /></svg>;
    case "reels": return <svg {...shared}><rect x="3" y="3" width="18" height="18" rx="5" /><path d="m10 8 6 4-6 4z" fill="currentColor" /><path d="m3.5 8 17 0M8 3.5l3 4.5m3-4.5 3 4.5" /></svg>;
    case "send": return <svg {...shared}><path d="m21 3-7.5 18-3.8-7.7L2 9.5z" /><path d="M21 3 9.7 13.3" /></svg>;
    case "heart": return <svg {...shared} fill={filled ? "currentColor" : "none"}><path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.4 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></svg>;
    case "bookmark": return <svg {...shared} fill={filled ? "currentColor" : "none"}><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" /></svg>;
    case "plus": return <svg {...shared}><path d="M12 5v14M5 12h14" /></svg>;
    case "more": return <svg {...shared} fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>;
    case "chevron": return <svg {...shared}><path d="m7 10 5 5 5-5" /></svg>;
    case "music": return <svg {...shared} width={13} height={13} fill="currentColor"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>;
    case "comment": return <svg {...shared}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></svg>;
    case "wifi": return <svg {...shared} width={15} height={15}><path d="M2 8a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0m-11 4a5 5 0 0 1 8 0" /><circle cx="12" cy="20" r="1" fill="currentColor" /></svg>;
    case "grid": return <svg {...shared}><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></svg>;
    case "phone": return <svg {...shared}><path d="M21 16.4v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 3.7 2 2 0 0 1 3.1 1.5h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L7 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z" /></svg>;
    case "message": return <svg {...shared}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></svg>;
    case "email": return <svg {...shared}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
    case "location": return <svg {...shared}><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>;
    case "contact": return <svg {...shared}><circle cx="9" cy="8" r="3.5" /><path d="M3 20v-1.5A4.5 4.5 0 0 1 7.5 14h3A4.5 4.5 0 0 1 15 18.5V20m4-10v6m-3-3h6" /></svg>;
    case "facebook": return <svg {...shared} fill="currentColor" stroke="none"><path d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.7V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V10H7.3v3h2.8v8z" /></svg>;
    case "youtube": return <svg {...shared}><path d="M21.5 7.3a2.5 2.5 0 0 0-1.8-1.8C18.1 5 12 5 12 5s-6.1 0-7.7.5a2.5 2.5 0 0 0-1.8 1.8A26 26 0 0 0 2 12a26 26 0 0 0 .5 4.7 2.5 2.5 0 0 0 1.8 1.8C5.9 19 12 19 12 19s6.1 0 7.7-.5a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.5-4.7Z" /><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none" /></svg>;
    case "instagram": return <svg {...shared}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.8" r="1" fill="currentColor" stroke="none" /></svg>;
    case "tiktok": return <svg {...shared}><path d="M14 4v10.5a4 4 0 1 1-3-3.9" /><path d="M14 4c.5 3 2.5 4.8 5.5 5" /></svg>;
    case "messenger": return <svg {...shared} fill="currentColor" stroke="none"><path d="M12 2C6.5 2 2 6.1 2 11.2c0 2.9 1.4 5.5 3.7 7.2V22l3.4-1.9c.9.2 1.9.4 2.9.4 5.5 0 10-4.1 10-9.2S17.5 2 12 2Zm1 12.4-2.6-2.8-5.1 2.8 5.6-6 2.7 2.8 5-2.8z" /></svg>;
    case "whatsapp": return <svg {...shared}><path d="M20.5 11.7a8.3 8.3 0 0 1-12.3 7.2L3 20l1.2-5.1a8.3 8.3 0 1 1 16.3-3.2Z" /><path d="M8.5 8.2c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.8 1.8c.1.2 0 .4-.1.6l-.6.7c-.2.2-.2.4-.1.6.6 1.1 1.5 2 2.7 2.6.2.1.4.1.6-.1l.8-.9c.2-.2.4-.2.6-.1l1.7.8c.3.1.4.3.4.5 0 .5-.2 1.2-.6 1.5-.4.4-1 .6-1.6.5-1-.1-2.6-.7-4.3-2.2-1.4-1.2-2.4-2.8-2.7-3.8-.3-1 .1-1.9.6-2.4Z" /></svg>;
    case "linkedin": return <svg {...shared}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M8 10v7m0-10v.1M12 17v-7m0 3a3 3 0 0 1 6 0v4" /></svg>;
    case "telegram": return <svg {...shared}><path d="m22 3-7 18-4-7-7-4z" /><path d="M22 3 11 14" /></svg>;
    case "x": return <svg {...shared}><path d="M5 4h4l10 16h-4zM19 4l-6 7m-2 2-6 7" /></svg>;
    case "shopee": return <svg {...shared}><path d="M4 8h16l-1 13H5L4 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3m1.5 4.5c-1.7-1.3-5.7-1.2-5.7.7 0 2 5.1 1.1 5.1 3.1 0 1.9-4.4 2.1-6.1.6" /></svg>;
    case "lazada": return <svg {...shared}><path d="m12 2 9 10-9 10L3 12z" /><path d="m12 2-3 10 3 10 3-10z" /></svg>;
    case "viber": return <svg {...shared}><path d="M5 4a15 15 0 0 1 14 0c1.3.8 2 2.2 2 3.8v6.4a4 4 0 0 1-4 4h-3l-4 3v-3H7a4 4 0 0 1-4-4V8c0-1.7.7-3.1 2-4Z" /><path d="M8 8c1 4 3 6 7 7m-6-9c.3 1.5 1 2.2 2.5 2.5M14 6c1.8.4 3.2 1.8 3.5 3.5" /></svg>;
    case "website": return <svg {...shared}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>;
    case "bag": return <svg {...shared}><path d="M5 8h14l1 13H4L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></svg>;
    case "arrow-right": return <svg {...shared}><path d="M4 12h16m-7-7 7 7-7 7" /></svg>;
    case "arrow-left": return <svg {...shared}><path d="M20 12H4m7 7-7-7 7-7" /></svg>;
    case "close": return <svg {...shared}><path d="m18 6-12 12M6 6l12 12" /></svg>;
    case "back": return <svg {...shared}><path d="m15 18-6-6 6-6" /></svg>;
    case "play": return <svg {...shared} fill="currentColor"><path d="m8 5 12 7-12 7z" /></svg>;
    default: return null;
  }
}

function SocialLinks({ profile }) {
  const links = buildProfileSocialLinks(profile);
  if (!links.length) return null;

  return (
    <section className="social-links" aria-label="Social and custom links">
      <div className="platform-list" tabIndex={0} aria-label="Scroll horizontally to browse social platforms">
        {links.map((link) => {
          const instagramIOSHref = link.icon === "instagram"
            ? getInstagramIOSHref(link.href, navigator.userAgent || "", navigator.maxTouchPoints || 0)
            : "";
          return (
            <a
              className="platform-item"
              href={instagramIOSHref || link.href}
              key={`${link.label}-${link.href}`}
              title={link.label}
              target={link.external && !instagramIOSHref ? "_blank" : undefined}
              rel={link.external && !instagramIOSHref ? "noopener noreferrer" : undefined}
            >
              <span className={`platform-icon platform-${link.icon}`}><Icon name={link.icon} size={23} /></span>
              <span className="platform-label">{link.label}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

function formatPrice(value) {
  return `₱${value.toLocaleString("en-PH")}`;
}

function productInquiryMessage(product) {
  return [
    "Hello, I would like to ask about selling this scrap board:",
    `Product: ${product.name}`,
    `Category: ${product.category}`,
    `Walk-in price: ${formatPrice(product.walkIn)}`,
    `Pickup price: ${formatPrice(product.pickup)}`,
    "",
    "Please let me know the inspection and pickup details.",
    "",
    "Thank you.",
  ].join("\n");
}

function emailHref(product, profile) {
  const subject = `Scrap board inquiry: ${product.name}`;
  return `mailto:${profile.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(productInquiryMessage(product))}`;
}

function downloadBuyerContact(profile) {
  const phone = getProfilePhoneNumber(profile);
  const escapeValue = (value) => String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
  const vCard = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeValue(profile.name || profile.business || "Scrap Board Buyer")}`,
    `ORG:${escapeValue(profile.business || "Scrap Board Buying")}`,
    `TITLE:${escapeValue(profile.role || "Scrap Board Buyer")}`,
    phone ? `TEL;TYPE=CELL:${escapeValue(phone)}` : "",
    profile.email ? `EMAIL:${escapeValue(profile.email)}` : "",
    profile.address ? `ADR;TYPE=WORK:;;${escapeValue(profile.address)}` : "",
    ...buildProfileSocialLinks(profile).map((socialLink) => `URL:${escapeValue(socialLink.href)}`),
    "NOTE:Walk-in and pickup buying. Final offer confirmed after inspection.",
    `URL:${escapeValue(window.location.origin)}`,
    "END:VCARD",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([vCard], { type: "text/vcard;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "scrap-board-buyer.vcf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ProductCard({ product, profile, contactActions, expandedInitially = false }) {
  const [expanded, setExpanded] = useState(expandedInitially);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const imageTouchStart = useRef(null);
  const gallery = product.gallery?.length ? product.gallery : [product.image];

  function startImageSwipe(event) {
    if (!event.isPrimary || event.button !== 0) return;
    imageTouchStart.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function finishImageSwipe(event) {
    if (!imageTouchStart.current) return;
    const deltaX = event.clientX - imageTouchStart.current.x;
    const deltaY = event.clientY - imageTouchStart.current.y;
    imageTouchStart.current = null;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    setActiveImageIndex((index) => (index + (deltaX < 0 ? 1 : -1) + gallery.length) % gallery.length);
  }

  return (
    <article className="product-card">
      <header className="product-card-header">
        <ProfileAvatar profile={profile} />
        <span><strong>{profile.name || profile.business || "Scrap Board Buyer"}</strong><small>{product.category}</small></span>
      </header>
      <div
        className="product-card-image"
        role="group"
        aria-roledescription="carousel"
        aria-label={`${product.name} photos. Swipe to browse.`}
        onPointerDown={startImageSwipe}
        onPointerUp={finishImageSwipe}
        onPointerCancel={() => { imageTouchStart.current = null; }}
        onLostPointerCapture={() => { imageTouchStart.current = null; }}
      >
        <img
          src={gallery[activeImageIndex]}
          alt={`${product.name} reference photo ${activeImageIndex + 1} of ${gallery.length}`}
          loading="lazy"
          draggable="false"
        />
      </div>
      {gallery.length > 1 && (
        <div className="product-image-pagination" aria-hidden="true">
          {gallery.map((image, index) => (
            <span className={index === activeImageIndex ? "active" : ""} key={`${image}-${index}`} />
          ))}
        </div>
      )}
      <div className="product-card-content">
        <h2 className="product-title">{product.name}</h2>
        <div className="product-prices">
          <span><small>Walk-in</small><strong>{formatPrice(product.walkIn)}</strong></span>
          <span><small>Pickup</small><strong>{formatPrice(product.pickup)}</strong></span>
        </div>
        <p className={`product-description${expanded ? " expanded" : ""}`}>{product.description}</p>
        <button className="product-more-button" type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? "less" : "more"}
        </button>
        {expanded && <p className="product-inspection-note">Reference photo only. Final category and offer are confirmed after inspection.</p>}
        <nav className="product-contact-actions" aria-label={`Contact about ${product.name}`}>
          <div className="product-contact-links">
            {contactActions.map((action) => (
              <a
                className="product-contact-button"
                href={action.label === "Email" ? emailHref(product, profile) : action.href}
                key={action.label}
                aria-label={`${action.label} about ${product.name}`}
                title={action.label}
                target={action.external ? "_blank" : undefined}
                rel={action.external ? "noopener noreferrer" : undefined}
              >
                <Icon name={action.icon} size={20} />
              </a>
            ))}
          </div>
          <button
            className="product-save-contact"
            type="button"
            onClick={() => downloadBuyerContact(profile)}
            aria-label="Save scrap board buyer contact"
          >
            <Icon name="contact" size={17} />
            <span>Save contact</span>
          </button>
        </nav>
      </div>
    </article>
  );
}

function ShopHome({ profile, contactActions }) {
  const [activeBannerImage, setActiveBannerImage] = useState(0);
  const bannerTouchStart = useRef(null);

  function finishBannerSwipe(event) {
    if (!bannerTouchStart.current) return;
    const { x, y } = bannerTouchStart.current;
    const deltaX = event.changedTouches[0].clientX - x;
    const deltaY = event.changedTouches[0].clientY - y;
    bannerTouchStart.current = null;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    setActiveBannerImage((index) => (
      index + (deltaX < 0 ? 1 : -1) + shopBannerImages.length
    ) % shopBannerImages.length);
  }

  return (
    <div className="shop-home">
      <header className="shop-account-header">
        <ProfileAvatar profile={profile} />
        <div><strong>{profile.name || profile.business || "Scrap Board Buyer"}</strong><span>{[profile.role, profile.business].filter(Boolean).join(" · ") || "Walk-in & pickup buying"}</span></div>
        <span className="shop-open-badge"><i /> Buying</span>
      </header>
      <section
        className="shop-image-carousel"
        aria-label="Scrap Board photos"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          bannerTouchStart.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={finishBannerSwipe}
        onTouchCancel={() => { bannerTouchStart.current = null; }}
      >
        <img src={shopBannerImages[activeBannerImage].src} alt={shopBannerImages[activeBannerImage].alt} />
        {shopBannerImages.length > 1 && (
          <div className="shop-image-pagination" role="group" aria-label="Choose a Scrap Board photo">
            {shopBannerImages.map((image, index) => (
              <button
                key={image.src}
                className={activeBannerImage === index ? "active" : ""}
                type="button"
                aria-label={`Show photo ${index + 1} of ${shopBannerImages.length}`}
                aria-pressed={activeBannerImage === index}
                onClick={() => setActiveBannerImage(index)}
              />
            ))}
          </div>
        )}
      </section>
      <section className="featured-products" id="product-list">
        <div className="shop-section-heading">
          <div><span className="eyebrow">TURN YOUR OLD BOARDS INTO CASH</span><h1>All buying prices</h1></div>
          <span className="shop-item-count">{products.length} items</span>
        </div>
        <div className="featured-product-grid">
          {products.map((product) => <ProductCard key={product.id} product={product} profile={profile} contactActions={contactActions} />)}
        </div>
      </section>
      <p className="price-disclaimer">Prices shown are from the supplied price list. Final board classification and offer are confirmed after inspection.</p>
    </div>
  );
}

function ImageViewer({ product, imageIndex, onClose, onChangeImage }) {
  const touchStart = useRef(null);
  const image = product.gallery[imageIndex];
  const move = (offset) => onChangeImage((imageIndex + offset + product.gallery.length) % product.gallery.length);
  function finishSwipe(event) {
    if (touchStart.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStart.current;
    touchStart.current = null;
    if (Math.abs(distance) > 45) move(distance < 0 ? 1 : -1);
  }
  return (
    <div className="image-viewer" role="dialog" aria-modal="true" aria-label={`${product.name} photo ${imageIndex + 1} of ${product.gallery.length}`} onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }} onTouchEnd={finishSwipe}>
      <button className="viewer-close" type="button" onClick={onClose} aria-label="Close image viewer"><Icon name="close" /></button>
      <span className="viewer-count">{imageIndex + 1} / {product.gallery.length}</span>
      <button className="viewer-arrow viewer-previous" type="button" onClick={() => move(-1)} aria-label="Previous photo"><Icon name="arrow-left" /></button>
      <img className="viewer-image" src={image} alt={`${product.name} photo ${imageIndex + 1}`} />
      <button className="viewer-arrow viewer-next" type="button" onClick={() => move(1)} aria-label="Next photo"><Icon name="arrow-right" /></button>
      <p className="viewer-caption">{product.name} · Reference photo</p>
    </div>
  );
}

function CameraIllustration() {
  return (
    <div className="digital-camera" aria-label="Retro digital camera">
      <div className="camera-controls">
        <div className="thumb-grip"><i /><i /><i /></div>
        <div className="camera-buttons"><span className="camera-button"><i className="rec-dot" /></span><span className="camera-button rotated">RING<br />FUNC.</span></div>
        <div className="scroll-wheel"><span className="wheel-label wheel-top">⚡</span><span className="wheel-label wheel-bottom">MF</span><span className="wheel-label wheel-left">▧</span><span className="wheel-label wheel-right">DISP.</span><span className="wheel-center">SCRL</span></div>
        <div className="camera-buttons"><span className="camera-button rotated">MENU</span><span className="camera-button">▶</span></div>
      </div>
      <div className="camera-lcd"><img src={photos.portrait} alt="Portrait on a retro digital camera screen" /><span className="lcd-indicator">● REC&nbsp; 00:14</span></div>
      <span className="camera-brand">DIGITAL CAMERA <small>HD</small></span>
    </div>
  );
}

function Post({ post, liked, saved, following, onLike, onSave, onFollow, onComment, onProfile }) {
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);
  const [muted, setMuted] = useState(true);

  function submitComment(event) {
    event.preventDefault();
    const text = comment.trim();
    if (!text) return;
    onComment(post.id, text);
    setComment("");
    setShowComments(true);
  }

  return (
    <article className="post">
      <header className="post-header">
        <button className="post-user post-profile-button" type="button" onClick={() => onProfile(post.username)}>
          <img className="post-avatar" src={post.avatar} alt="" />
          <span className="post-meta"><strong>{post.username}</strong><span className="post-audio">{post.location || (post.audio && <><Icon name="music" /> {post.audio}</>)}</span></span>
        </button>
        <div className="post-header-actions">
          {!following && <button className="follow-button" type="button" onClick={() => onFollow(post.username)}>Follow</button>}
          <button className="icon-button" type="button" aria-label={`More options for ${post.username}'s post`}><Icon name="more" /></button>
        </div>
      </header>
      <div className="post-media" onDoubleClick={() => onLike(post.id)}>
        <img className="scene-image" src={post.image} alt={`Post by ${post.username}`} />
        {post.camera && <><div className="scene-shade" /><CameraIllustration /><span className="carousel-pill">1/5</span></>}
        {post.camera && <button className="mute-button" type="button" aria-label={muted ? "Turn sound on" : "Mute sound"} onClick={() => setMuted((value) => !value)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />{muted ? <><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></> : <><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></>}</svg></button>}
      </div>
      <div className="post-footer">
        <div className="post-actions">
          <div className="action-group">
            <button className={`icon-button${liked ? " liked" : ""}`} type="button" aria-label={liked ? "Unlike post" : "Like post"} aria-pressed={liked} onClick={() => onLike(post.id)}><Icon name="heart" filled={liked} /></button>
            <button className="icon-button" type="button" aria-label="Show comments" onClick={() => setShowComments((value) => !value)}><Icon name="comment" /></button>
            <button className="icon-button" type="button" aria-label="Share post"><Icon name="send" /></button>
          </div>
          <button className={`icon-button${saved ? " saved" : ""}`} type="button" aria-label={saved ? "Remove bookmark" : "Save post"} aria-pressed={saved} onClick={() => onSave(post.id)}><Icon name="bookmark" filled={saved} /></button>
        </div>
        <p className="like-count">{(post.likes + (liked ? 1 : 0)).toLocaleString()} likes</p>
        <p className="caption"><strong>{post.username}</strong> {post.caption}</p>
        <button className="view-comments" type="button" onClick={() => setShowComments((value) => !value)}>View all {post.comments.length + 36} comments</button>
        {showComments && <div className="comments-list">{post.comments.map((text, index) => <p key={`${post.id}-${index}`}><strong>{index === 0 ? "julliana3335" : "d_a_f14"}</strong> {text}</p>)}</div>}
        <form className="comment-form" onSubmit={submitComment}><input aria-label="Add a comment" placeholder="Add a comment…" value={comment} onChange={(event) => setComment(event.target.value)} /><button type="submit" disabled={!comment.trim()}>Post</button></form>
        <time className="post-time">{post.id === 1 ? "2 HOURS AGO" : "1 DAY AGO"}</time>
      </div>
    </article>
  );
}

const navItems = [
  { name: "Home", icon: "home" }, { name: "Search", icon: "search" },
  { name: "Explore", icon: "explore" }, { name: "Reels", icon: "reels" },
  { name: "Messages", icon: "send" }, { name: "Notifications", icon: "heart" },
];

function NavItems({ active, onChange, compact = false }) {
  return navItems.map((item) => (
    <button className={`nav-item${active === item.name ? " active" : ""}`} key={item.name} type="button" aria-label={item.name} aria-current={active === item.name ? "page" : undefined} onClick={() => onChange(item.name)}>
      <Icon name={item.icon} filled={item.icon === "home" && active === item.name} />{!compact && <span>{item.name}</span>}
    </button>
  ));
}

function Sidebar({ active, onChange, contactActions, profile }) {
  return (
    <aside className="sidebar">
      <button className="sidebar-logo" type="button" onClick={() => onChange("Home")}>Instagram</button>
      <nav className="side-links" aria-label="Main navigation">
        {navItems.slice(0, 2).map((item) => <button className={`nav-item${active === item.name ? " active" : ""}`} key={item.name} type="button" aria-label={item.name} aria-current={active === item.name ? "page" : undefined} onClick={() => onChange(item.name)}><Icon name={item.icon} filled={item.icon === "home" && active === item.name} /><span>{item.name}</span></button>)}
        {contactActions.map((contact) => <a className="nav-item contact-action" key={contact.label} href={contact.href} aria-label={contact.label} title={contact.label} target={contact.external ? "_blank" : undefined} rel={contact.external ? "noreferrer" : undefined}><Icon name={contact.icon} /><span>{contact.label}</span></a>)}
        <button className="nav-item create-link" type="button" onClick={() => onChange("Create")}><Icon name="plus" /><span>Create</span></button>
        <button className={`nav-item profile-link${active === "Profile" ? " active" : ""}`} type="button" onClick={() => onChange("Profile")}><ProfileAvatar profile={profile} /><span>Profile</span></button>
      </nav>
      <button className="nav-item more-link" type="button" onClick={() => onChange("More")}><Icon name="more" /><span>More</span></button>
    </aside>
  );
}

function BuyerSidebar({ onOpenShop, profile }) {
  return (
    <aside className="suggestions">
      <div className="buyer-sidebar-profile">
        <ProfileAvatar profile={profile} />
        <span><strong>{profile.name || profile.business || "Scrap Board Buyer"}</strong><small>{profile.role || profile.business || "Walk-in & pickup buying"}</small></span>
      </div>
      <div className="suggestion-heading"><strong>We buy</strong><span>10 categories</span></div>
      <div className="buyer-sidebar-item"><span className="buyer-sidebar-icon">A</span><span><strong>Coded boards</strong><small>A1 through A5</small></span></div>
      <div className="buyer-sidebar-item"><span className="buyer-sidebar-icon">#</span><span><strong>Non-code boards</strong><small>16 through 256</small></span></div>
      <div className="buyer-sidebar-rates"><span>Walk-in offers<strong>₱50–₱1,300</strong></span><span>Pickup offers<strong>₱40–₱1,280</strong></span></div>
      <button className="buyer-sidebar-shop" type="button" onClick={onOpenShop}>Browse all prices <Icon name="arrow-right" size={16} /></button>
      <p className="sidebar-note">Prices are guide amounts. Final category and offer are confirmed after board inspection.</p>
      <p className="copyright">SCRAP BOARD · BUYER ACCOUNT</p>
    </aside>
  );
}

function MobileNav({ active, onChange, contactActions, profile }) {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {navItems.slice(0, 2).map((item) => <button className={`nav-item${active === item.name ? " active" : ""}`} key={item.name} type="button" aria-label={item.name} aria-current={active === item.name ? "page" : undefined} onClick={() => onChange(item.name)}><Icon name={item.icon} filled={item.icon === "home" && active === item.name} /><span>{item.name}</span></button>)}
      {contactActions.map((contact) => <a className="nav-item contact-action" key={contact.label} href={contact.href} aria-label={contact.label} title={contact.label} target={contact.external ? "_blank" : undefined} rel={contact.external ? "noreferrer" : undefined}><Icon name={contact.icon} /><span>{contact.label}</span></a>)}
      <button className={`nav-item${active === "Profile" ? " active" : ""}`} type="button" aria-label="Profile" aria-current={active === "Profile" ? "page" : undefined} onClick={() => onChange("Profile")}><ProfileAvatar profile={profile} /><span>Profile</span></button>
    </nav>
  );
}

function SearchPage({ profile, contactActions }) {
  const [query, setQuery] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(null);
  const normalizedQuery = query.trim().toLowerCase();
  const matches = products.filter((product) => (
    `${product.name} ${product.category} ${product.description} ${product.walkIn} ${product.pickup}`
      .toLowerCase()
      .includes(normalizedQuery)
  ));
  return (
    <section className="page-panel search-page">
      <h1>Find a board</h1>
      <label className="search-field"><Icon name="search" size={19} /><input autoFocus aria-label="Search products by name, category, or price" placeholder="Search board or category" value={query} onChange={(event) => { setQuery(event.target.value); setSelectedProductId(null); }} /></label>
      <div className="panel-title"><strong>{query ? `${matches.length} products` : "All products"}</strong>{query && <button type="button" onClick={() => { setQuery(""); setSelectedProductId(null); }}>Clear</button>}</div>
      <div className="product-search-results">
        {matches.map((product) => (
          <div className="product-search-item" key={product.id}>
            <button
              className={`product-search-result${selectedProductId === product.id ? " selected" : ""}`}
              type="button"
              aria-pressed={selectedProductId === product.id}
              onClick={() => setSelectedProductId((id) => id === product.id ? null : product.id)}
            >
              <img src={product.image} alt="" />
              <span><strong>{product.name}</strong><small>{product.category} · Walk-in {formatPrice(product.walkIn)} · Pickup {formatPrice(product.pickup)}</small></span>
              <Icon name="chevron" size={16} />
            </button>
            {selectedProductId === product.id && (
              <div className="search-product-detail" aria-live="polite">
                <ProductCard key={product.id} product={product} profile={profile} contactActions={contactActions} expandedInitially />
              </div>
            )}
          </div>
        ))}
      </div>
      {matches.length === 0 && <p className="empty-state">No boards found. Try a name like A1 or a category such as coded board.</p>}
    </section>
  );
}

function ExplorePage({ posts }) {
  const images = [...posts.map((post) => post.image), ...explorePhotos];
  return <section className="page-panel explore-page"><div className="page-title"><h1>Explore</h1><span>Discover something new</span></div><div className="explore-grid">{images.map((image, index) => <button type="button" className={`explore-tile${index === 2 || index === 7 ? " tall" : ""}`} key={`${image}-${index}`} aria-label={`Explore photo ${index + 1}`}><img src={image} alt="" />{index % 3 === 0 && <span><Icon name="reels" size={19} /></span>}</button>)}</div></section>;
}

function ReelsPage() {
  const reels = [photos.portrait, photos.beach, photos.food, photos.travel];
  return <section className="page-panel reels-page"><div className="page-title"><h1>Reels</h1><span>Short videos, big moments</span></div><div className="reels-grid">{reels.map((image, index) => <article className="reel-card" key={image}><img src={image} alt="" /><span className="reel-play"><Icon name="play" size={38} /></span><div className="reel-caption"><img src={[photos.letche, photos.juliana, photos.david, photos.ocean][index]} alt="" /><strong>{["let_che", "julliana3335", "d_a_f14", "jasu.exe_"][index]}</strong><span>♥ {["1.2K", "842", "2.1K", "567"][index]}</span></div></article>)}</div></section>;
}

function MessagesPage({ onProfile }) {
  const [selected, setSelected] = useState("julliana3335");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState([]);
  function sendMessage(event) {
    event.preventDefault();
    if (!message.trim()) return;
    setSent((items) => [...items, message.trim()]);
    setMessage("");
  }
  return (
    <section className="messages-page">
      <div className="inbox">
        <header><h1>Messages</h1><strong>your_daily_vibe</strong></header>
        <label className="search-field"><Icon name="search" size={18} /><input placeholder="Search" /></label>
        <div className="inbox-tabs"><button className="selected" type="button">Messages</button><button type="button">Requests</button></div>
        {suggestedPeople.map((person) => <button className={`message-person${selected === person.name ? " selected" : ""}`} key={person.name} type="button" onClick={() => setSelected(person.name)}><img src={person.image} alt="" /><span><strong>{person.name}</strong><small>{person.name === selected && sent.length ? sent[sent.length - 1] : "Tap to chat · 2h"}</small></span></button>)}
      </div>
      <div className="chat-pane">
        <div className="chat-profile"><img src={suggestedPeople.find((person) => person.name === selected)?.image || photos.juliana} alt="" /><strong>{selected}</strong><button type="button" onClick={() => onProfile(selected)}>View profile</button></div>
        <div className="chat-body"><div className="chat-intro"><img src={suggestedPeople.find((person) => person.name === selected)?.image || photos.juliana} alt="" /><strong>{selected}</strong><span>Instagram · Say hello to your new friend.</span></div>{sent.map((text, index) => <p className="sent-message" key={`${text}-${index}`}>{text}</p>)}</div>
        <form className="message-form" onSubmit={sendMessage}><input placeholder="Message..." value={message} onChange={(event) => setMessage(event.target.value)} aria-label="Message" /><button type="submit" disabled={!message.trim()}>Send</button></form>
      </div>
    </section>
  );
}

function ProfilePage({ frameRef, startupComplete, visible }) {
  const search = window.location.search;
  const cardUrl = `/elegance-card.html${search}${search ? "&" : "?"}embedded=1&startup=1`;

  return (
    <section
      className={`profile-elegance${visible ? " is-visible" : ""}${startupComplete ? "" : " is-startup"}`}
      aria-label="Elegance business card"
      aria-hidden={!visible && startupComplete}
    >
      <iframe ref={frameRef} title="Elegance business card" src={cardUrl} />
    </section>
  );
}

function NotificationsPage({ following, onFollow, onProfile }) {
  return <section className="page-panel notifications-page"><h1>Notifications</h1><h2>This week</h2>{suggestedPeople.map((person, index) => <div className="notification-row" key={person.name}><img src={person.image} alt="" /><p><strong>{person.name}</strong> {index === 0 ? "started following you." : "and others are new to Instagram."} <span>{index + 1}h</span></p><button className={following[person.name] ? "following-button" : "primary-button"} type="button" onClick={() => onFollow(person.name)}>{following[person.name] ? "Following" : "Follow"}</button></div>)}</section>;
}

function CreateDialog({ onClose, onCreate }) {
  const [image, setImage] = useState("");
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  function selectImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file to create a post.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImage(reader.result);
        setError("");
      } else {
        setError("That image could not be opened. Please try another file.");
      }
    };
    reader.onerror = () => setError("That image could not be opened. Please try another file.");
    reader.readAsDataURL(file);
  }
  function submit(event) {
    event.preventDefault();
    if (!image) {
      setError("Select a photo before sharing your post.");
      return;
    }
    onCreate(image, caption);
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <header><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button><strong id="create-title">Create new post</strong><button type="submit" form="create-post-form" className="dialog-share" disabled={!image}>Share</button></header>
        <form id="create-post-form" onSubmit={submit}>
          <label className="upload-area">{image ? <img src={image} alt="Selected post preview" /> : <><span className="upload-icon"><Icon name="grid" size={44} /></span><strong>Drag photos and videos here</strong><span className="primary-button">Select from computer</span></>}<input type="file" accept="image/*" onChange={selectImage} /></label>
          {image && <textarea placeholder="Write a caption..." value={caption} onChange={(event) => setCaption(event.target.value)} aria-label="Write a caption" />}
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </section>
    </div>
  );
}

export default function App() {
  const appShellRef = useRef(null);
  const [activeNav, setActiveNav] = useState("Home");
  const [startupComplete, setStartupComplete] = useState(false);
  const [profileName, setProfileName] = useState("your_daily_vibe");
  const [profileData, setProfileData] = useState({});
  const [posts, setPosts] = useState(initialPosts);
  const [liked, setLiked] = useState({});
  const [saved, setSaved] = useState({});
  const [following, setFollowing] = useState({});
  const [creating, setCreating] = useState(false);
  const [shopRoute, setShopRoute] = useState(() => {
    const savedRoute = window.history.state?.scrapBoardRoute;
    if (savedRoute?.page === "viewer" && products.some((product) => product.id === savedRoute.productId)) {
      const product = products.find((item) => item.id === savedRoute.productId);
      const imageIndex = Number.isInteger(savedRoute.imageIndex) && savedRoute.imageIndex >= 0 && savedRoute.imageIndex < product.gallery.length ? savedRoute.imageIndex : 0;
      return { ...savedRoute, imageIndex };
    }
    return { page: "home" };
  });
  const shopRouteRef = useRef(shopRoute);
  const eleganceCardFrameRef = useRef(null);
  const contactActions = useMemo(() => buildContactActions(profileData), [profileData]);

  function scrollToProducts() {
    appShellRef.current
      ?.querySelector("#product-list")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  useEffect(() => {
    function handleEleganceMessage(event) {
      if (event.origin !== window.location.origin) return;
      if (event.source !== eleganceCardFrameRef.current?.contentWindow) return;
      if (event.data?.type === "elegance:profile-data") {
        const profile = event.data.profile;
        if (!profile || typeof profile !== "object") return;
        setProfileData({
          name: typeof profile.name === "string" ? profile.name : "",
          business: typeof profile.business === "string" ? profile.business : "",
          role: typeof profile.role === "string" ? profile.role : "",
          phone: typeof profile.phone === "string" ? profile.phone : "",
          phoneLink: typeof profile.phoneLink === "string" ? profile.phoneLink : "",
          email: typeof profile.email === "string" ? profile.email : "",
          address: typeof profile.address === "string" ? profile.address : "",
          address_link: typeof profile.address_link === "string" ? profile.address_link : "",
          facebook: typeof profile.facebook === "string" ? profile.facebook : "",
          youtube: typeof profile.youtube === "string" ? profile.youtube : "",
          profile_image_url: typeof profile.profile_image_url === "string" ? profile.profile_image_url : "",
          custom_links: Array.isArray(profile.custom_links)
            ? profile.custom_links
              .filter((link) => link && typeof link === "object")
              .map((link) => ({
                label: typeof link.label === "string" ? link.label : "",
                url: typeof link.url === "string" ? link.url : "",
                icon: typeof link.icon === "string" ? link.icon : "",
                type: typeof link.type === "string" ? link.type : "",
              }))
            : [],
        });
      }
      if (event.data?.type === "elegance:intro-complete") {
        setStartupComplete(true);
      }
      if (event.data?.type === "elegance:show-products") {
        setStartupComplete(true);
        navigateSection("Home");
        window.requestAnimationFrame(scrollToProducts);
      }
    }

    window.addEventListener("message", handleEleganceMessage);
    eleganceCardFrameRef.current?.contentWindow?.postMessage(
      { type: "instagram:request-profile-data" },
      window.location.origin,
    );
    return () => window.removeEventListener("message", handleEleganceMessage);
  }, []);

  function changeShopRoute(route, mode = "push") {
    shopRouteRef.current = route;
    const state = { ...(window.history.state || {}), scrapBoardRoute: route };
    if (mode === "replace") window.history.replaceState(state, "");
    else window.history.pushState(state, "");
    setShopRoute(route);
  }

  function goBackInShop() {
    if (shopRouteRef.current.page !== "home") window.history.back();
  }

  function showShop() {
    if (activeNav !== "Home") setActiveNav("Home");
    window.requestAnimationFrame(scrollToProducts);
  }

  function navigateSection(name) {
    if (name !== "Home" && shopRouteRef.current.page !== "home") {
      changeShopRoute({ page: "home" }, "replace");
    }
    setActiveNav(name);
  }

  useEffect(() => {
    const state = { ...(window.history.state || {}), scrapBoardRoute: shopRouteRef.current };
    window.history.replaceState(state, "");
    function handlePopState(event) {
      const route = event.state?.scrapBoardRoute;
      if (route?.page === "viewer") {
        const product = products.find((item) => item.id === route.productId);
        if (product) {
          const imageIndex = Number.isInteger(route.imageIndex) && route.imageIndex >= 0 && route.imageIndex < product.gallery.length ? route.imageIndex : 0;
          shopRouteRef.current = { ...route, imageIndex };
          setShopRoute(shopRouteRef.current);
          return;
        }
      }
      shopRouteRef.current = { page: "home" };
      setShopRoute(shopRouteRef.current);
    }
    function handleEscape(event) {
      if (event.key === "Escape" && creating) setCreating(false);
      if (event.key === "Escape" && !creating) goBackInShop();
      if (shopRouteRef.current.page !== "viewer") return;
      const product = products.find((item) => item.id === shopRouteRef.current.productId);
      if (!product) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const offset = event.key === "ArrowRight" ? 1 : -1;
        const imageIndex = (shopRouteRef.current.imageIndex + offset + product.gallery.length) % product.gallery.length;
        changeShopRoute({ ...shopRouteRef.current, imageIndex }, "replace");
      }
    }
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [creating]);

  const title = activeNav === "Profile"
    ? (profileName === "your_daily_vibe" ? profileData.name || profileName : profileName)
    : activeNav;
  const toggleLike = (id) => setLiked((state) => ({ ...state, [id]: !state[id] }));
  const toggleSave = (id) => setSaved((state) => ({ ...state, [id]: !state[id] }));
  const toggleFollow = (username) => setFollowing((state) => ({ ...state, [username]: !state[username] }));
  const openProfile = (username) => {
    setProfileName(username);
    setActiveNav("Profile");
  };
  const addComment = (id, text) => setPosts((items) => items.map((post) => post.id === id ? { ...post, comments: [...post.comments, text] } : post));
  const createPost = (image, caption) => {
    setPosts((items) => [{
      id: Date.now(),
      username: profileData.name || "your_daily_vibe",
      avatar: profileData.profile_image_url,
      image,
      caption: caption || "New post ✨",
      likes: 0,
      comments: [],
      location: "Just now",
    }, ...items]);
    setCreating(false);
    setActiveNav("Home");
  };
  const page = useMemo(() => {
    if (activeNav === "Search") return <SearchPage profile={profileData} contactActions={contactActions} />;
    if (activeNav === "Explore") return <ExplorePage posts={posts} />;
    if (activeNav === "Reels") return <ReelsPage />;
    if (activeNav === "Messages") return <MessagesPage onProfile={openProfile} />;
    if (activeNav === "Notifications") return <NotificationsPage following={following} onFollow={toggleFollow} onProfile={openProfile} />;
    if (activeNav === "Profile") return null;
    if (activeNav === "Home") return <>
      <SocialLinks profile={profileData} />
      <ShopHome profile={profileData} contactActions={contactActions} />
    </>;
    return <section className="empty-page"><h1>{activeNav}</h1><p>This demo keeps your activity local to this page.</p><button className="primary-button" type="button" onClick={() => navigateSection("Home")}>Back to home</button></section>;
  }, [activeNav, contactActions, following, liked, posts, profileData, profileName, saved, shopRoute]);

  return (
    <div ref={appShellRef} className={`app-shell${activeNav === "Profile" ? " profile-mode" : ""}${startupComplete ? "" : " is-startup"}`} id="home">
      <Sidebar active={activeNav} onChange={(name) => name === "Create" ? setCreating(true) : navigateSection(name)} contactActions={contactActions} profile={profileData} />
      <main className="feed-column">
        {activeNav !== "Home" && <div className="mobile-page-heading"><button className="icon-button" type="button" aria-label="Back to home" onClick={() => navigateSection("Home")}><Icon name="back" /></button><strong>{title}</strong><span /></div>}
        {page}
        <ProfilePage
          frameRef={eleganceCardFrameRef}
          startupComplete={startupComplete}
          visible={activeNav === "Profile"}
        />
        <MobileNav active={activeNav} onChange={navigateSection} contactActions={contactActions} profile={profileData} />
      </main>
      <BuyerSidebar onOpenShop={showShop} profile={profileData} />
      {creating && <CreateDialog onClose={() => setCreating(false)} onCreate={createPost} />}
      {["Home", "Search"].includes(activeNav) && shopRoute.page === "viewer" && (() => {
        const product = products.find((item) => item.id === shopRoute.productId);
        if (!product) return null;
        return <ImageViewer product={product} imageIndex={shopRoute.imageIndex} onClose={goBackInShop} onChangeImage={(imageIndex) => changeShopRoute({ ...shopRouteRef.current, imageIndex }, "replace")} />;
      })()}
    </div>
  );
}
