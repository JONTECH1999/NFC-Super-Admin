export const CALL_ACTION_ICON = 'fa-solid fa-phone';
export const TEXT_ACTION_ICON = 'fa-regular fa-comment-dots';

// Messenger's native thread URI needs the numeric ID returned by this m.me username.
const MESSENGER_THREAD_IDS = new Map([
  ['aljon11onsi', '100010495785411'],
]);

const TIKTOK_PROFILE_IDS = new Map([
  ['edewow_kwentomoyaneh', '6559171232993083393'],
]);

export function isPhoneActionIcon(icon) {
  return icon === CALL_ACTION_ICON || icon === TEXT_ACTION_ICON;
}

export function isValidPhoneActionDestination(value) {
  const phone = String(value || '')
    .trim()
    .replace(/^(?:tel|sms):/i, '')
    .split('?')[0]
    .trim();
  return /^\+?[\d\s().-]{3,80}$/.test(phone);
}

export function getGoogleReviewUrl(links, fallback = '') {
  const link = Array.isArray(links)
    ? links.find((item) => item?.type === 'google_review' && typeof item.url === 'string')
    : null;
  return link?.url.trim() || fallback;
}

export function updateGoogleReviewLink(links, value) {
  const existingLinks = Array.isArray(links)
    ? links.filter((item) => item?.type !== 'google_review')
    : [];
  const url = String(value || '').trim();
  if (!url) return existingLinks;

  return [
    ...existingLinks,
    {
      id: 'google-review',
      type: 'google_review',
      label: 'Rate us on Google',
      icon: 'fa-brands fa-google',
      url,
    },
  ];
}

export function getMessengerAppHref(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    return '';
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.hostname.toLowerCase() !== 'm.me') {
    return '';
  }

  const pathParts = url.pathname.split('/').filter(Boolean);
  if (pathParts.length !== 1) return '';

  let username;
  try {
    username = decodeURIComponent(pathParts[0]);
  } catch {
    return '';
  }

  const threadId = /^\d+$/.test(username)
    ? username
    : MESSENGER_THREAD_IDS.get(username.toLowerCase());
  if (!threadId) return '';

  return `fb-messenger://user-thread/${threadId}${url.search}`;
}

export function getTikTokAppHref(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    return '';
  }

  if (!['tiktok.com', 'www.tiktok.com'].includes(url.hostname.toLowerCase())) {
    return '';
  }

  const pathParts = url.pathname.split('/').filter(Boolean);
  if (pathParts.length !== 1 || !pathParts[0].startsWith('@')) return '';

  let username;
  try {
    username = decodeURIComponent(pathParts[0].slice(1));
  } catch {
    return '';
  }
  if (!/^[a-z0-9._]+$/i.test(username)) return '';

  const userId = TIKTOK_PROFILE_IDS.get(username.toLowerCase());
  if (!userId) return '';

  return `snssdk1233://user/profile/${userId}`;
}

export function getInstagramUniversalLink(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    return '';
  }

  if (!['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase())) {
    return '';
  }

  const pathParts = url.pathname.split('/').filter(Boolean);
  if (pathParts.length !== 1) return '';

  let username;
  try {
    username = decodeURIComponent(pathParts[0].replace(/^@/, ''));
  } catch {
    return '';
  }
  if (!/^[a-z0-9._]+$/i.test(username)) return '';

  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
}

export function isIOSDevice(userAgent, maxTouchPoints = 0) {
  return /iPhone|iPad|iPod/i.test(userAgent)
    || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function getInstagramIOSHref(value, userAgent, maxTouchPoints = 0) {
  return isIOSDevice(userAgent, maxTouchPoints)
    ? getInstagramUniversalLink(value)
    : '';
}

function openNativeAppFirst(event, webUrl, appUrl, fallbackToWeb = true) {
  if (!appUrl || !isIOSDevice(navigator.userAgent || '', navigator.maxTouchPoints || 0)) return;

  event.preventDefault();
  if (!fallbackToWeb) {
    window.location.href = appUrl;
    return;
  }

  let appOpened = false;
  let fallbackTimer;
  const clearFallback = () => {
    appOpened = true;
    window.clearTimeout(fallbackTimer);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', clearFallback);
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') clearFallback();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', clearFallback);
  fallbackTimer = window.setTimeout(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', clearFallback);
    if (!appOpened) window.location.href = webUrl;
  }, 1500);

  window.location.href = appUrl;
}

export function openSocialAppFirst(event, webUrl) {
  const messengerHref = getMessengerAppHref(webUrl);
  if (messengerHref) {
    openNativeAppFirst(event, webUrl, messengerHref);
    return;
  }

  openNativeAppFirst(event, webUrl, getTikTokAppHref(webUrl), false);
}

export function resolveCustomLinkDestination(link) {
  const destination = String(link?.url || '').trim();
  if (isPhoneActionIcon(link?.icon)) {
    const phone = destination
      .replace(/^(?:tel|sms):/i, '')
      .split('?')[0]
      .replace(/[^\d+]/g, '');
    const isText = link.icon === TEXT_ACTION_ICON;
    return {
      href: isValidPhoneActionDestination(destination)
        ? `${isText ? 'sms' : 'tel'}:${phone}`
        : '',
      external: false,
    };
  }
  if (!destination) return { href: '', external: false };
  if (/^https?:\/\//i.test(destination)) {
    return { href: destination, external: true };
  }
  if (/^(?:mailto|sms|tel):/i.test(destination)) {
    return { href: destination, external: false };
  }
  return { href: `https://${destination}`, external: true };
}
