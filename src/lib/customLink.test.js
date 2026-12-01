import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getGoogleReviewUrl,
  getMessengerAppHref,
  getInstagramIOSHref,
  getInstagramUniversalLink,
  getTikTokAppHref,
  isIOSDevice,
  openSocialAppFirst,
  updateGoogleReviewLink,
} from './customLink.js';

test('stores a Google review link separately from social buttons', () => {
  const links = updateGoogleReviewLink(
    [{ id: 'social-1', type: 'social', label: 'Instagram', url: 'https://instagram.com/example' }],
    'https://search.google.com/local/writereview?placeid=example',
  );

  assert.equal(links.length, 2);
  assert.equal(getGoogleReviewUrl(links), 'https://search.google.com/local/writereview?placeid=example');
  assert.equal(getGoogleReviewUrl([]), '');
  assert.equal(getGoogleReviewUrl([{ type: 'social', url: 'https://example.com' }], 'fallback'), 'fallback');
});

test('clearing the Google review field removes only its dedicated link', () => {
  const links = updateGoogleReviewLink([
    { type: 'google_review', url: 'https://search.google.com/local/writereview?placeid=example' },
    { type: 'social', label: 'Instagram', url: 'https://instagram.com/example' },
  ], '');

  assert.deepEqual(links, [
    { type: 'social', label: 'Instagram', url: 'https://instagram.com/example' },
  ]);
});

test('creates a direct Messenger app link from the m.me username', () => {
  assert.equal(
    getMessengerAppHref('https://m.me/aljon11onsi'),
    'fb-messenger://user-thread/100010495785411',
  );
});

test('preserves Messenger query parameters and rejects non-thread links', () => {
  assert.equal(
    getMessengerAppHref('https://m.me/aljon11onsi?ref=card'),
    'fb-messenger://user-thread/100010495785411?ref=card',
  );
  assert.equal(
    getMessengerAppHref('https://m.me/100010495785411'),
    'fb-messenger://user-thread/100010495785411',
  );
  assert.equal(getMessengerAppHref('https://m.me/another-user'), '');
  assert.equal(getMessengerAppHref('https://m.me/rn/aljon11onsi'), '');
  assert.equal(getMessengerAppHref('https://messenger.com/t/aljon11onsi'), '');
  assert.equal(getMessengerAppHref('javascript:alert(1)'), '');
});

test('creates a TikTok app link from the known profile ID', () => {
  assert.equal(
    getTikTokAppHref('https://www.tiktok.com/@edewow_kwentomoyaneh?lang=en'),
    'snssdk1233://user/profile/6559171232993083393',
  );
  assert.equal(
    getTikTokAppHref('https://tiktok.com/@sample.user/'),
    '',
  );
  assert.equal(
    getTikTokAppHref('https://www.tiktok.com/@EdeWow_KwentoMoyaneh'),
    'snssdk1233://user/profile/6559171232993083393',
  );
});

test('does not treat TikTok video links or unrelated hosts as profile links', () => {
  assert.equal(getTikTokAppHref('https://www.tiktok.com/@sample/video/123'), '');
  assert.equal(getTikTokAppHref('https://example.com/@sample'), '');
});

test('creates a direct Instagram HTTPS profile link for Universal Links', () => {
  assert.equal(
    getInstagramUniversalLink('https://www.instagram.com/aljon_alonzo/'),
    'https://www.instagram.com/aljon_alonzo/',
  );
  assert.equal(
    getInstagramUniversalLink('https://instagram.com/@sample_user/'),
    'https://www.instagram.com/sample_user/',
  );
  assert.equal(getInstagramUniversalLink('https://www.instagram.com/p/ABC123/'), '');
  assert.equal(getInstagramUniversalLink('https://example.com/sample_user'), '');
});

test('uses the Instagram Universal Link only for iOS devices', () => {
  assert.equal(
    getInstagramIOSHref('https://www.instagram.com/aljon_alonzo?ref=card', 'Mozilla/5.0 (iPhone)'),
    'https://www.instagram.com/aljon_alonzo/',
  );
  assert.equal(
    getInstagramIOSHref('https://www.instagram.com/aljon_alonzo/', 'Mozilla/5.0 (Android)'),
    '',
  );
});

test('detects iOS devices including touch-enabled iPadOS browsers', () => {
  assert.equal(isIOSDevice('Mozilla/5.0 (iPhone)'), true);
  assert.equal(isIOSDevice('Mozilla/5.0 (Macintosh)', 5), true);
  assert.equal(isIOSDevice('Mozilla/5.0 (Windows NT 10.0)'), false);
});

test('hands TikTok off to iOS without redirecting back to its browser page', () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let assignedHref = '';
  let prevented = false;

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'Mozilla/5.0 (iPhone)', maxTouchPoints: 0 },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: {
        set href(value) {
          assignedHref = value;
        },
      },
      setTimeout() {
        throw new Error('TikTok handoff should not schedule a web fallback.');
      },
    },
  });

  try {
    openSocialAppFirst(
      { preventDefault: () => { prevented = true; } },
      'https://www.tiktok.com/@edewow_kwentomoyaneh',
    );
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      delete globalThis.navigator;
    }
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      delete globalThis.window;
    }
  }

  assert.equal(prevented, true);
  assert.equal(assignedHref, 'snssdk1233://user/profile/6559171232993083393');
});

test('does not send Instagram profile URLs through a custom app scheme', () => {
  let prevented = false;
  openSocialAppFirst({ preventDefault: () => { prevented = true; } }, 'https://www.instagram.com/aljon_alonzo/');

  assert.equal(prevented, false);
});
