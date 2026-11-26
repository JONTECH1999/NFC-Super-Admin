import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { QRCodeSVG } from "qrcode.react";
import { getImageFocalInfo } from "./lib/imageFocalPoint.js";
import {
  profilesTable,
  resolveSiteDataTables,
  siteId,
  supabase,
} from "./lib/supabase.js";

const profileImage = document.querySelector(".hero > img");
const saveContactButton = document.querySelector("#save-contact-button");
const showQrButton = document.querySelector("#show-qr-button");
const installButton = document.querySelector("#install-button");
const installButtonLabel = document.querySelector("#install-button-label");
const actionStatus = document.querySelector("#profile-action-status");
const qrDialog = document.querySelector("#qr-dialog");
const qrCodeContainer = document.querySelector("#profile-qr-code");
const installDialog = document.querySelector("#install-dialog");
const installHelpCopy = document.querySelector("#install-help-copy");

if (!profileImage) {
  throw new Error("Luna's profile image element is missing.");
}

if (
  !saveContactButton
  || !showQrButton
  || !installButton
  || !installButtonLabel
  || !actionStatus
  || !qrDialog
  || !qrCodeContainer
  || !installDialog
  || !installHelpCopy
) {
  throw new Error("Luna's profile action controls are incomplete.");
}

const profileUrl = new URL(window.location.href);
profileUrl.search = "";
profileUrl.hash = "";
const shareUrl = profileUrl.toString();

createRoot(qrCodeContainer).render(createElement(QRCodeSVG, {
  value: shareUrl,
  size: 220,
  level: "H",
  includeMargin: true,
  title: "Luna Reyes profile QR code",
}));

const escapeVCardText = (value) => String(value)
  .replace(/\\/g, "\\\\")
  .replace(/\r\n|\r|\n/g, "\\n")
  .replace(/,/g, "\\,")
  .replace(/;/g, "\\;");

saveContactButton.addEventListener("click", () => {
  try {
    const address = [
      "",
      "",
      "28 Camia Street, Barangay 185",
      "Caloocan",
      "Metro Manila",
      "1427",
      "Philippines",
    ].map(escapeVCardText).join(";");
    const vCard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Reyes;Luna;;;",
      "FN:Luna Reyes",
      "TITLE:Product Designer",
      "TEL;TYPE=CELL:+639675989845",
      "EMAIL;TYPE=INTERNET:johnmarkerserrano055@gmail.com",
      `ADR;TYPE=HOME:${address}`,
      `URL:${escapeVCardText(shareUrl)}`,
      "END:VCARD",
      "",
    ].join("\r\n");
    const contactUrl = URL.createObjectURL(new Blob([vCard], {
      type: "text/vcard;charset=utf-8",
    }));
    const downloadLink = document.createElement("a");
    downloadLink.href = contactUrl;
    downloadLink.download = "Luna-Reyes.vcf";
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(contactUrl), 1000);
    actionStatus.textContent = "Luna's contact file has been downloaded.";
  } catch (error) {
    console.error("Unable to create Luna's contact file:", error);
    actionStatus.textContent = "The contact file could not be created. Please try again.";
  }
});

showQrButton.addEventListener("click", () => {
  qrDialog.showModal();
});

document.querySelectorAll(".profile-dialog [data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => {
    button.closest("dialog")?.close();
  });
});

[qrDialog, installDialog].forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
});

const isStandalone = window.matchMedia("(display-mode: standalone)").matches
  || window.navigator.standalone === true;
let deferredInstallPrompt = window.deferredInstallPrompt || null;

if (isStandalone) {
  installButton.disabled = true;
  installButtonLabel.textContent = "Installed";
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installButton.disabled = true;
  installButtonLabel.textContent = "Installed";
  actionStatus.textContent = "Luna's card has been installed.";
});

const showInstallHelp = () => {
  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isAppleMobile) {
    installHelpCopy.textContent = "In Safari, tap Share, then choose Add to Home Screen.";
  } else if (/Android/i.test(navigator.userAgent)) {
    installHelpCopy.textContent = "Open your browser menu and choose Install app or Add to Home Screen.";
  } else {
    installHelpCopy.textContent = "Open your browser menu and choose Install Luna Reyes or Install page as app.";
  }
  installDialog.showModal();
};

installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    showInstallHelp();
    return;
  }

  const installPrompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    actionStatus.textContent = choice.outcome === "accepted"
      ? "Luna's card is being installed."
      : "Installation was canceled.";
  } catch (error) {
    console.error("Unable to start Luna's app installation:", error);
    actionStatus.textContent = "The install prompt could not be opened. Showing manual instructions.";
    showInstallHelp();
  }
});

const frame = document.createElement("div");
frame.className = "hero-photo-frame";
frame.setAttribute("aria-label", "Replaceable profile photo");
profileImage.parentNode.insertBefore(frame, profileImage);
frame.append(profileImage);

const revealTargets = document.querySelectorAll(
  ".bio, .profile-actions, .contact-details, .portfolio-item, .profile-sections > .glass-panel",
);

if ("IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.12,
    rootMargin: "0px 0px -24px 0px",
  });

  revealTargets.forEach((target) => {
    target.classList.add("scroll-reveal");
    revealObserver.observe(target);
  });
}

async function loadAdminProfileImage() {
  await resolveSiteDataTables();
  const { data, error } = await supabase
    .from(profilesTable)
    .select("profile_image_url")
    .eq("site_id", siteId)
    .maybeSingle();

  if (error) {
    console.error("Unable to load Luna's D3 profile image:", error);
    return;
  }

  if (typeof data?.profile_image_url !== "string" || !data.profile_image_url.trim()) {
    return;
  }

  const imageInfo = getImageFocalInfo(data.profile_image_url.trim());
  if (!/^https?:|^data:image\//i.test(imageInfo.cleanUrl)) {
    console.error("Luna's D3 profile image URL is not a supported image URL.");
    return;
  }

  const replacement = new Image();
  replacement.onload = () => {
    profileImage.style.objectPosition = imageInfo.objectPosition;
    profileImage.src = imageInfo.cleanUrl;
    profileImage.alt = "Luna Reyes profile portrait";
  };
  replacement.onerror = () => {
    console.error("Unable to load Luna's D3 profile image.");
  };
  replacement.src = imageInfo.cleanUrl;
}

loadAdminProfileImage().catch((error) => {
  console.error("Unable to load Luna's D3 profile image:", error);
});
