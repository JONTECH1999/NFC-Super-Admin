export function getInstallMethod({
  userAgent = "",
  maxTouchPoints = 0,
  isStandalone = false,
  hasNativePrompt = false,
}) {
  if (isStandalone) return "installed";
  if (hasNativePrompt) return "prompt";

  if (
    /iPhone|iPad|iPod/i.test(userAgent)
    || (/Macintosh|MacIntel/i.test(userAgent) && maxTouchPoints > 1)
  ) {
    return "ios";
  }
  if (/Android/i.test(userAgent)) return "android-manual";

  const isSafari = /Safari/i.test(userAgent)
    && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(userAgent);
  if (/Macintosh|MacIntel/i.test(userAgent) && isSafari) return "mac-safari";
  return "desktop-manual";
}
