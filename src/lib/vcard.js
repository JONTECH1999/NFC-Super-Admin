function escapeVCardValue(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

export function createVCardNameFields(value) {
  const fullName = String(value || "").trim();
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const givenName = nameParts.shift() || "";
  const familyName = nameParts.length > 0 ? nameParts.pop() : "";
  const additionalName = nameParts.join(" ");

  return [
    `N:${escapeVCardValue(familyName)};${escapeVCardValue(givenName)};${escapeVCardValue(additionalName)};;`,
    `FN:${escapeVCardValue(fullName)}`,
  ];
}
