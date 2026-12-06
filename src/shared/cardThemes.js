const baseCardThemes = [
  { value: 'dark', label: 'Pitch Black', color: '#000000', chromeColor: '#000000', light: false },
  { value: 'light', label: 'Warm Beige', color: '#a87232', chromeColor: '#f4f0e8', light: true },
  { value: 'red', label: 'Crimson Red', color: '#e63946', chromeColor: '#120406', light: false },
  { value: 'blue', label: 'Royal Blue', color: '#1d70f5', chromeColor: '#040a18', light: false },
  { value: 'white', label: 'Pure White', color: '#ffffff', chromeColor: '#ffffff', light: true },
  { value: 'lavender', label: 'Soft Lavender', color: '#8b72cc', chromeColor: '#f2effa', light: true },
  { value: 'emerald', label: 'Emerald Green', color: '#10b981', chromeColor: '#03140e', light: false },
];

export const CARD_DESIGN_THEMES = [
  { value: 'glassmorphism', label: 'Glassmorphism', color: '#6f9fc8', chromeColor: '#eaf2fa', light: true, description: 'Frosted glass, transparency and blur.' },
  { value: 'neumorphism', label: 'Neumorphism', color: '#7586a5', chromeColor: '#e5e9f1', light: true, description: 'Soft, sculpted surfaces and shadows.' },
  { value: 'neobrutalism', label: 'Neobrutalism', color: '#f25b4b', chromeColor: '#fff3d8', light: true, description: 'Bold color, thick outlines and hard shadows.' },
  { value: 'minimalism', label: 'Minimalism', color: '#626970', chromeColor: '#f8f8f6', light: true, description: 'Quiet colors, clear type and open space.' },
  { value: 'flat-design', label: 'Flat Design', color: '#3178c6', chromeColor: '#f1f5f8', light: true, description: 'Simple shapes and solid color.' },
  { value: 'material-design', label: 'Material Design', color: '#6750a4', chromeColor: '#f5f1fb', light: true, description: 'Layered surfaces and clear elevation.' },
  { value: 'fluent-design', label: 'Fluent Design', color: '#0078d4', chromeColor: '#edf5fc', light: true, description: 'Soft depth, acrylic and smooth surfaces.' },
  { value: 'skeuomorphism', label: 'Skeuomorphism', color: '#8c5c37', chromeColor: '#efe3cf', light: true, description: 'Warm materials, gradients and inset detail.' },
  { value: 'dark-ui', label: 'Dark UI', color: '#38c4b8', chromeColor: '#090e14', light: false, description: 'Deep charcoal surfaces with crisp contrast.' },
  { value: 'cyberpunk', label: 'Cyberpunk', color: '#ff35ca', chromeColor: '#11091b', light: false, description: 'Neon accents, dark panels and glow.' },
  { value: 'sci-fi-hud', label: 'Sci-Fi HUD', color: '#3bdcf2', chromeColor: '#06151c', light: false, description: 'Technical grids, mono type and data panels.' },
  { value: 'aurora-ui', label: 'Aurora UI', color: '#8e72f5', chromeColor: '#0d1323', light: false, description: 'Atmospheric color gradients and soft light.' },
  { value: '3d-ui', label: '3D UI', color: '#5d94f4', chromeColor: '#101a2b', light: false, description: 'Dimensional layers and deep shadows.' },
  { value: 'holographic-ui', label: 'Holographic UI', color: '#b66ee8', chromeColor: '#f6f0fb', light: true, description: 'Iridescent accents and reflective surfaces.' },
  { value: 'bento-grid', label: 'Bento Grid', color: '#536be8', chromeColor: '#f1f3fa', light: true, description: 'Rearranged content in modular cards.' },
  { value: 'swiss-design', label: 'Swiss Design', color: '#d93636', chromeColor: '#faf9f6', light: true, description: 'Precise grids, strong alignment and type.' },
  { value: 'brutalism', label: 'Brutalism', color: '#171717', chromeColor: '#f1eee5', light: true, description: 'Raw typography, square corners and contrast.' },
  { value: 'retro-vintage', label: 'Retro / Vintage', color: '#a95738', chromeColor: '#f0e3c9', light: true, description: 'Printed-paper tones and classic serif type.' },
  { value: 'y2k', label: 'Y2K', color: '#20bcd5', chromeColor: '#eef7fb', light: true, description: 'Chrome-like gradients and playful color.' },
  { value: 'editorial-design', label: 'Editorial Design', color: '#803c35', chromeColor: '#f5efe6', light: true, description: 'Magazine-inspired typography and composition.' },
];

export const CARD_THEME_OPTIONS = [...baseCardThemes, ...CARD_DESIGN_THEMES];
export const CARD_THEME_LABELS = Object.fromEntries(
  CARD_THEME_OPTIONS.map(({ value, label }) => [value, label]),
);
export const CARD_THEME_COLORS = Object.fromEntries(
  CARD_THEME_OPTIONS.map(({ value, chromeColor }) => [value, chromeColor]),
);
export const CARD_THEME_VALUES = new Set(CARD_THEME_OPTIONS.map(({ value }) => value));
export const DESIGN_THEME_VALUES = new Set(CARD_DESIGN_THEMES.map(({ value }) => value));
export const LIGHT_CARD_THEME_VALUES = new Set(
  CARD_THEME_OPTIONS.filter(({ light }) => light).map(({ value }) => value),
);

const themePathSlug = (value) => value
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
const cardThemesByPath = new Map(
  CARD_THEME_OPTIONS.flatMap((theme) => [
    [`/${theme.value}`, theme],
    [`/${themePathSlug(theme.label)}`, theme],
  ]),
);
cardThemesByPath.set("/3dui", CARD_DESIGN_THEMES.find(({ value }) => value === "3d-ui"));
export const CARD_THEME_ROUTE_SLUGS = [...cardThemesByPath.keys()].map((path) => path.slice(1));

export function getCardThemeByPath(pathname) {
  const normalizedPath = String(pathname || "").replace(/\/+$/, "").toLowerCase() || "/";
  return cardThemesByPath.get(normalizedPath) || null;
}
