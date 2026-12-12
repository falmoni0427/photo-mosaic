// 評価の検出のキャッシュの形（dev/evalcore.js の末尾）: 読み戻した値が元とまったく同じになること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeCache, decodeCache, sameValue, encodeIfExact } from '../dev/evalcore.js';

test('JSON で失われる値（TypedArray・NaN・±Infinity・-0・undefined）も同じ値に戻る', () => {
  const v = {
    dets: [{ rect: { x: 1.5, y: -0, w: 3, h: 4 }, score: 0.25, sig: new Float32Array([0.1, NaN, 2]), tile: null }],
    scene: { vivid: Infinity, low: -Infinity, nothing: undefined },
    faces: null,
    bins: new Uint8Array([1, 2, 255]),
    flag: true,
    s: 'あ',
  };
  const back = decodeCache(encodeCache(v));
  assert.ok(sameValue(back, v));
  assert.ok(back.bins instanceof Uint8Array);
  assert.ok(Object.is(back.dets[0].rect.y, -0));
  assert.ok('nothing' in back.scene);
  assert.equal(encodeIfExact(v) !== null, true);
});

test('sameValue は型・キーの並び・-0 の違いを見分ける', () => {
  assert.equal(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 }), false);
  assert.equal(sameValue([0], [-0]), false);
  assert.equal(sameValue(new Float32Array([1]), new Float64Array([1])), false);
  assert.equal(sameValue({ a: undefined }, {}), false);
  assert.equal(sameValue([1, [2, { c: NaN }]], [1, [2, { c: NaN }]]), true);
});

test('保存できない型（Map・クラスの値）や、穴のある配列は保存しない（null）', () => {
  assert.equal(encodeIfExact({ m: new Map() }), null);
  assert.equal(encodeIfExact({ d: new Date(0) }), null);
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(encodeIfExact([1, , 3]), null);
});
