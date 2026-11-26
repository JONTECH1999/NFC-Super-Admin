import assert from "node:assert/strict";
import test from "node:test";
import {
  explicitThemePaths,
  getExplicitThemeRedirect,
  getUiTemplate,
  getUiTemplateByPath,
  reservedSitePaths,
  uiTemplates,
} from "./siteTemplates.js";

test("theme catalog has unique IDs and resolves IDs without casing differences", () => {
  const ids = uiTemplates.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(getUiTemplate("MIDNIGHT-MONOCHROME")?.name, "Midnight");
  assert.equal(getUiTemplate("unknown-theme"), null);
});

test("theme paths normalize casing and trailing slashes", () => {
  for (const template of uiTemplates) {
    for (const path of template.paths) {
      assert.equal(getUiTemplateByPath(path)?.id, template.id);
    }
  }
  assert.equal(getUiTemplateByPath("/Corporate-Wave/")?.id, "corporate-wave");
  assert.equal(getUiTemplateByPath("/scrapboard.html")?.id, "scrapboard-buyer");
  assert.equal(getUiTemplateByPath("/unknown"), null);
});

test("friendly theme URLs redirect to their static page and stay reserved", () => {
  assert.equal(getExplicitThemeRedirect("/ELEGANCE/"), "/elegance.html");
  assert.equal(explicitThemePaths.has("/scrapboard"), true);
  assert.equal(reservedSitePaths.has("corporate-wave"), true);
  assert.equal(reservedSitePaths.has("scrapboard"), true);
});
