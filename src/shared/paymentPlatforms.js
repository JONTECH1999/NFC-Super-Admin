const bankPlatform = (id, label, domain) => ({ id, label, domain });

export const PAYMENT_PLATFORMS = [
  bankPlatform("bank-transfer-other", "Bank Transfer (Other)", ""),
  bankPlatform("bdo", "BDO Unibank", "www.bdo.com.ph"),
  bankPlatform("bpi", "BPI", "www.bpi.com.ph"),
  bankPlatform("metrobank", "Metrobank", "www.metrobank.com.ph"),
  bankPlatform("landbank", "LandBank", "www.landbank.com"),
  bankPlatform("unionbank", "UnionBank", "www.unionbankph.com"),
  bankPlatform("rcbc", "RCBC", "www.rcbc.com"),
  bankPlatform("pnb", "PNB", "www.pnb.com.ph"),
  bankPlatform("security-bank", "Security Bank", "www.securitybank.com"),
  bankPlatform("china-bank", "China Bank", "www.chinabank.ph"),
  bankPlatform("eastwest", "EastWest Bank", "www.eastwestbanker.com"),
  bankPlatform("psbank", "PSBank", "www.psbank.com.ph"),
  bankPlatform("bank-of-commerce", "Bank of Commerce", "www.bankcom.com.ph"),
  bankPlatform("gotyme", "GoTyme Bank", "www.gotyme.com.ph"),
  bankPlatform("maya-bank", "Maya Bank", "www.mayabank.ph"),
  bankPlatform("cimb", "CIMB Bank", "www.cimbbank.com.ph"),
  bankPlatform("tonik", "Tonik Bank", "tonikbank.com"),
  bankPlatform("uno", "UNO Digital Bank", "www.uno.bank"),
  bankPlatform("maribank", "MariBank", "www.maribank.ph"),
  bankPlatform("uniondigital", "UnionDigital Bank", "uniondigitalbank.io"),
  bankPlatform("ofbank", "OFBank", "www.ofbank.com.ph"),
  bankPlatform("gcash", "GCash", ""),
  bankPlatform("maya", "Maya", ""),
  bankPlatform("coinsph", "Coins.ph", "coins.ph"),
  bankPlatform("shopeepay", "ShopeePay", "shopee.ph"),
  bankPlatform("grabpay", "GrabPay", "www.grab.com"),
  bankPlatform("paypal", "PayPal", ""),
];

const platformsById = new Map(PAYMENT_PLATFORMS.map((platform) => [platform.id, platform]));
const localLogos = {
  gcash: "/gcash-icon.webp",
  maya: "/maya-icon.png",
  paypal: "/paypal-icon.png",
};

export function getPaymentPlatform(platformId) {
  return platformsById.get(platformId) || (
    platformId === "bank"
      ? platformsById.get("bank-transfer-other")
      : PAYMENT_PLATFORMS[0]
  );
}

export function getPaymentPlatformLogoUrl(platformId) {
  const platform = getPaymentPlatform(platformId);
  if (localLogos[platform.id]) return localLogos[platform.id];
  if (!platform.domain) return "";
  const domainUrl = encodeURIComponent(`https://${platform.domain}`);
  return `https://www.google.com/s2/favicons?domain_url=${domainUrl}&sz=128`;
}

export function getPaymentPlatformFallbackIcon(platformId) {
  const platform = getPaymentPlatform(platformId);
  return platform.id === "paypal"
    ? "fa-brands fa-paypal"
    : "fa-solid fa-building-columns";
}
