import test from 'node:test';
import assert from 'node:assert/strict';
import { externalBrowserUrl, isLineApp, visibleHeight, EXTERNAL_PARAM } from '../js/inapp.js';

// 実際の UA の形（版は例）
const LINE_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0';
const LINE_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.71 Mobile Safari/537.36 Line/14.10.0/IAB';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const BASE = 'https://example.github.io/mosaic-app/';

test('isLineApp: LINE の中のブラウザ（iOS・Android）だけ。大文字・小文字は区別する', () => {
  assert.equal(isLineApp(LINE_IOS), true);
  assert.equal(isLineApp(LINE_ANDROID), true);
  assert.equal(isLineApp(SAFARI), false);
  assert.equal(isLineApp(CHROME), false);
  assert.equal(isLineApp(SAFARI.replace('Safari/604.1', 'Safari/604.1 LINE/14.9.0')), false);
  assert.equal(isLineApp(SAFARI.replace('Safari/604.1', 'Safari/604.1 line/14.9.0')), false);
  assert.equal(isLineApp(SAFARI.replace('Safari/604.1', 'Safari/604.1 Pipeline/2')), false);
  assert.equal(isLineApp(''), false);
  assert.equal(isLineApp(undefined), false);
});

test('externalBrowserUrl: LINE なら openExternalBrowser=1 を付けた URL', () => {
  assert.equal(EXTERNAL_PARAM, 'openExternalBrowser');
  assert.equal(externalBrowserUrl(LINE_IOS, BASE), `${BASE}?openExternalBrowser=1`);
  assert.equal(externalBrowserUrl(LINE_ANDROID, `${BASE}index.html`), `${BASE}index.html?openExternalBrowser=1`);
});

test('externalBrowserUrl: 今のクエリとハッシュは残す', () => {
  assert.equal(externalBrowserUrl(LINE_IOS, `${BASE}?a=1&b=%E3%81%82#top`), `${BASE}?a=1&b=%E3%81%82&openExternalBrowser=1#top`);
  assert.equal(externalBrowserUrl(LINE_IOS, `${BASE}#x`), `${BASE}?openExternalBrowser=1#x`);
  assert.equal(externalBrowserUrl(LINE_IOS, `${BASE}?`), `${BASE}?openExternalBrowser=1`);
});

test('externalBrowserUrl: 印が既にあれば移らない（古い LINE などで行ったり来たりしない）', () => {
  assert.equal(externalBrowserUrl(LINE_IOS, `${BASE}?openExternalBrowser=1`), null);
  assert.equal(externalBrowserUrl(LINE_ANDROID, `${BASE}?a=1&openExternalBrowser=1#x`), null);
  assert.equal(externalBrowserUrl(LINE_IOS, `${BASE}?openExternalBrowser=0`), null);
  // 付けた URL をもう一度渡しても null
  assert.equal(externalBrowserUrl(LINE_IOS, externalBrowserUrl(LINE_IOS, `${BASE}?a=1#x`)), null);
});

test('externalBrowserUrl: LINE 以外・読めない URL は null', () => {
  assert.equal(externalBrowserUrl(SAFARI, BASE), null);
  assert.equal(externalBrowserUrl(CHROME, `${BASE}?a=1`), null);
  assert.equal(externalBrowserUrl(LINE_IOS, 'not a url'), null);
});

test('visibleHeight: visualViewport の高さ（端数は切り捨て）、拡大中は拡大前に直す、無ければ innerHeight', () => {
  assert.equal(visibleHeight({ visualViewport: { height: 620.6, scale: 1 }, innerHeight: 700 }), 620);
  assert.equal(visibleHeight({ visualViewport: { height: 310, scale: 2 }, innerHeight: 700 }), 620);
  assert.equal(visibleHeight({ visualViewport: { height: 620, scale: 0 }, innerHeight: 700 }), 620);
  assert.equal(visibleHeight({ innerHeight: 700 }), 700);
  assert.equal(visibleHeight({ visualViewport: { height: 0, scale: 1 }, innerHeight: 700 }), 0);
  assert.equal(visibleHeight({ visualViewport: { height: NaN, scale: 1 }, innerHeight: 700 }), 0);
});
