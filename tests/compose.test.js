import test from 'node:test';
import assert from 'node:assert/strict';
import { composeBlur, composeBlurSteps, prepareBlur, scaleHide } from '../js/compose.js';
import { applyHideRegions, createBlurCache, runSteps } from '../js/blur.js';
import { createState, hideRects, keepRects, addHide, keepInRect, toggleRegion } from '../js/editor.js';
import { facePlan } from '../js/faces.js';
import { scaleRect } from '../js/geometry.js';

const W = 240, H = 180;
const noise = (w, h, seed = 7) => {
  let s = seed;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i++) { s = (s * 1103515245 + 12345) >>> 0; data[i] = (i & 3) === 3 ? 255 : s >>> 24; }
  return { data, width: w, height: h };
};
const person = (rect, keep = false) => ({ rect, decision: keep ? 'keep' : 'hide', small: false });

// 人 3 人（自動でぼかす・利用者がぼかす・自動でぼかす）・安全網・囲んでぼかした範囲・ぼかさない範囲のある状態。
// ぼかさない範囲には、利用者がぼかした人・囲んでぼかした範囲・自動でぼかしている人がかかる
function scene() {
  let s = createState(
    [person({ x: 20, y: 20, w: 60, h: 120 }), person({ x: 90, y: 30, w: 50, h: 110 }, true), person({ x: 60, y: 100, w: 50, h: 60 })],
    [{ rect: { x: 150, y: 10, w: 30, h: 15 }, blurH: 90, owners: [] }],
  );
  s = addHide(s, { x: 160, y: 100, w: 50, h: 40 });
  s = toggleRegion(s, 2);   // 利用者がぼかした人（user）
  s = keepInRect(s, { x: 100, y: 90, w: 80, h: 40 });
  return s;
}

test('composeBlur（縮尺 1）は、編集状態のぼかす範囲・ぼかさない範囲で applyHideRegions を直接呼んだ結果と同じ（8a レビュー M4）', () => {
  const img = noise(W, H);
  const s = scene();
  assert.deepEqual(composeBlur(img, s, null, 1).data, applyHideRegions(img, hideRects(s), keepRects(s)).data);
  // モザイクの計画があれば、その hide・keep
  const plan = facePlan(s, [{ rect: { x: 100, y: 35, w: 20, h: 24 }, score: 0.9, cls: 'own' }], W, H);
  assert.deepEqual(composeBlur(img, s, plan, 1).data, applyHideRegions(img, plan.hide, plan.keep).data);
});

// くり抜く場面: 後ろの人 2 人（ぼかす）と、その前のぼかさない子（Task 12）
function cutScene() {
  return createState([
    person({ x: 20, y: 5, w: 150, h: 175 }), person({ x: 60, y: 50, w: 60, h: 120 }, true), person({ x: 150, y: 20, w: 60, h: 100 }),
  ]);
}

test('くり抜いた計画でも、表示（縮尺 k）と保存（縮尺 1）は同じ計画を縮めただけ。かけらは元の四角のぼかした絵を使う（Task 12）', () => {
  const s = cutScene();
  const plan = facePlan(s, [], W, H);
  assert.ok(plan.parts.size === 1 && plan.hide.some((r) => r.src && r.holes), '前提: 後ろの人がくり抜かれていない');
  const img = noise(W, H, 5);
  assert.deepEqual(composeBlur(img, s, plan, 1).data, applyHideRegions(img, plan.hide, plan.keep).data);
  const k = 0.5;
  const small = noise(W * k, H * k, 9);
  assert.deepEqual(composeBlur(small, s, plan, k).data, applyHideRegions(small, plan.hide.map((r) => scaleHide(r, k)), []).data);
  // 先に作った人ごとの絵だけで、くり抜いた計画を作れる（新しく作らない）
  const cache = createBlurCache();
  runSteps(prepareBlur(img, s, plan, 1, cache));
  const warmed = cache.size;
  assert.deepEqual(composeBlur(img, s, plan, 1, cache).data, composeBlur(img, s, plan, 1).data);
  assert.equal(cache.size, warmed);
});

test('scaleHide: 形と blurH・src・holes だけを縮め、area・user などほかの項目は落とさない（8a レビュー M4・Task 12）', () => {
  const r = { x: 10, y: 20, w: 30, h: 40, blurH: 80, area: true, user: true, extra: 'x' };
  assert.deepEqual(scaleHide(r, 0.5), { x: 5, y: 10, w: 15, h: 20, blurH: 40, area: true, user: true, extra: 'x' });
  assert.deepEqual(scaleHide({ x: 10, y: 20, w: 30, h: 40 }, 0.5), { x: 5, y: 10, w: 15, h: 20 });
  const c = { x: 10, y: 20, w: 30, h: 40, src: { x: 0, y: 0, w: 60, h: 80 }, holes: [{ x: 2, y: 4, w: 6, h: 8 }], of: 3 };
  assert.deepEqual(scaleHide(c, 0.5), { x: 5, y: 10, w: 15, h: 20, src: { x: 0, y: 0, w: 30, h: 40 }, holes: [{ x: 1, y: 2, w: 3, h: 4 }], of: 3 });
});

test('composeBlur（縮尺 k）: 範囲を縮めて、利用者の［ぼかす］の印も表示に届く', () => {
  const k = 0.5;
  const small = noise(W * k, H * k, 3);
  const s = scene();
  const want = applyHideRegions(small, hideRects(s).map((r) => scaleHide(r, k)), keepRects(s).map((r) => scaleRect(r, k)));
  assert.deepEqual(composeBlur(small, s, null, k).data, want.data);
  // user の印が落ちると、ぼかさない範囲の中の利用者の範囲が外れて結果が変わる（印が届いていることの確かめ）
  const dropped = applyHideRegions(small, hideRects(s).map((r) => { const { user, ...rest } = scaleHide(r, k); return rest; }), keepRects(s).map((r) => scaleRect(r, k)));
  assert.notDeepEqual(dropped.data, want.data);
});

test('人ごとのぼかした絵（キャッシュ・先に作る）を使っても、全体を計算した結果と 1 画素も変わらない', () => {
  const img = noise(W, H, 11);
  let s = scene();
  const cache = createBlurCache();
  // 写真を開いた後に、ぼかす・ぼかさないに関わらず先に作る
  runSteps(prepareBlur(img, s, null, 1, cache));
  const warmed = cache.size;
  assert.ok(warmed >= 4, `先に作った数 ${warmed}`);
  // タップで切り替えるたびに、キャッシュありとなしで同じ。先に作った後は新しく作らない
  for (const id of [1, 2, 1, 2]) {
    s = toggleRegion(s, id);
    assert.deepEqual(composeBlur(img, s, null, 1, cache).data, composeBlur(img, s, null, 1).data, `#${id}`);
    assert.equal(cache.size, warmed);
  }
  // 少しずつ進める版も同じ結果
  assert.deepEqual(runSteps(composeBlurSteps(img, s, null, 1, cache)).data, composeBlur(img, s, null, 1).data);
});
