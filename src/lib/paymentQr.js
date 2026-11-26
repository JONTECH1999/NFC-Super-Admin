export async function copyPaymentNumberToClipboard(value) {
  const paymentNumber = String(value || "").trim();
  if (!paymentNumber) throw new Error("A payment number is required to copy.");
  await navigator.clipboard.writeText(paymentNumber);
}

export async function downloadPaymentQrImage(imageUrl, label = "payment") {
  if (!imageUrl) throw new Error("A payment QR image URL is required.");

  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`QR image request failed with status ${response.status}.`);
  const imageBlob = await response.blob();
  const contentType = imageBlob.type.split(";")[0].toLowerCase();
  if (!contentType.startsWith("image/") || imageBlob.size === 0) {
    throw new Error("The QR image response was empty or was not an image.");
  }

  const extension = contentType.split("/")[1] || "png";
  const safeLabel = String(label || "payment")
    .trim()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    || "payment";
  const downloadUrl = URL.createObjectURL(imageBlob);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = `${safeLabel}-qr.${extension === "jpeg" ? "jpg" : extension}`;
  document.body.appendChild(downloadLink);

  try {
    downloadLink.click();
  } finally {
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  }
}
