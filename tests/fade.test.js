import test from 'node:test';
import assert from 'node:assert/strict';
import { fadeAlpha, FADE_MS, reducedMotion } from '../js/fade.js';

test('fadeAlpha: 始めは 0、200ms で 1、その後も 1', () => {
  assert.equal(FADE_MS, 200);
  assert.equal(fadeAlpha(0), 0);
  assert.equal(fadeAlpha(-5), 0);
  assert.equal(fadeAlpha(NaN), 0);
  assert.equal(fadeAlpha(200), 1);
  assert.equal(fadeAlpha(1000), 1);
});

test('fadeAlpha: 途中は 0〜1 で増え続け、ease-out（前半で半分以上）', () => {
  let prev = 0;
  for (let t = 10; t < 200; t += 10) {
    const a = fadeAlpha(t);
    assert.ok(a > prev && a < 1, `t=${t} a=${a}`);
    prev = a;
  }
  assert.ok(fadeAlpha(100) > 0.5);
});

test('reducedMotion: matchMedia が無ければ false、合えば true', () => {
  const saved = globalThis.matchMedia;
  try {
    delete globalThis.matchMedia;
    assert.equal(reducedMotion(), false);
    globalThis.matchMedia = (q) => ({ matches: q.includes('reduce') });
    assert.equal(reducedMotion(), true);
    globalThis.matchMedia = () => ({ matches: false });
    assert.equal(reducedMotion(), false);
  } finally {
    if (saved) globalThis.matchMedia = saved; else delete globalThis.matchMedia;
  }
});
