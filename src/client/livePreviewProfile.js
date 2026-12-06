export function mergePreviewProfile(form, pendingProfileData, hasThemeDraft) {
  const previewProfile = { ...form, ...pendingProfileData };
  if (hasThemeDraft) previewProfile.theme_mode = form.theme_mode;
  return previewProfile;
}
