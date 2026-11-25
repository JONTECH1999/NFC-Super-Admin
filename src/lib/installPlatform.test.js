import assert from "node:assert/strict";
import test from "node:test";
import { getInstallMethod } from "./installPlatform.js";

const base = {
  maxTouchPoints: 0,
  isStandalone: false,
  hasNativePrompt: false,
};

test("prefers the browser install prompt when it is available", () => {
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0",
    hasNativePrompt: true,
  }), "prompt");
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Linux; Android 14) SamsungBrowser/26.0",
    hasNativePrompt: true,
  }), "prompt");
});

test("provides platform-specific fallback methods", () => {
  assert.equal(getInstallMethod({ ...base, userAgent: "Mozilla/5.0 (iPhone)" }), "ios");
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Macintosh) Safari/605.1",
    maxTouchPoints: 5,
  }), "ios");
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Macintosh) Safari/605.1",
  }), "mac-safari");
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/121.0",
  }), "desktop-manual");
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/120.0",
  }), "android-manual");
});

test("recognizes an already installed app before checking for a prompt", () => {
  assert.equal(getInstallMethod({
    ...base,
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0",
    isStandalone: true,
    hasNativePrompt: true,
  }), "installed");
});
