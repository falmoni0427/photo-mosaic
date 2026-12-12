import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fitView, clampView, zoomAt, panBy, pinchView, toImage, toScreen, zoomLevel, smallestAt, tapDecision, MAX_ZOOM,
  focusZoom, FOCUS_MIN_WIDTH, focusFit, FOCUS_FIT,
} from '../js/viewport.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('写真全体が収まるように中央に置く', () => {
  const v = fitView(2000, 1000, 400, 400);
  close(v.s, 0.2);
  close(v.tx, 0);
  close(v.ty, 100);
});

test('画面と写真の座標は行き来できる', () => {
  const v = { s: 0.5, tx: 10, ty: -20 };
  const p = toScreen(v, 100, 200);
  const q = toImage(v, p.x, p.y);
  close(q.x, 100);
  close(q.y, 200);
});

test('指の位置を止めたまま拡大する', () => {
  const v = fitView(1000, 1000, 500, 500);
  const before = toImage(v, 100, 300);
  const z = zoomAt(v, 2, 100, 300);
  const after = toImage(z, 100, 300);
  close(after.x, before.x);
  close(after.y, before.y);
  close(z.s, v.s * 2);
});

test('全体より小さくはならず、上限より大きくもならない。拡大中は写真の外を見せない', () => {
  const fit = fitView(1000, 500, 400, 400);
  const small = clampView({ s: fit.s / 4, tx: 0, ty: 0 }, 1000, 500, 400, 400);
  close(small.s, fit.s);
  close(small.ty, fit.ty);
  const big = clampView({ s: fit.s * 100, tx: 0, ty: 0 }, 1000, 500, 400, 400);
  close(big.s, fit.s * MAX_ZOOM);
  const panned = clampView(panBy({ s: fit.s * 4, tx: 0, ty: 0 }, 500, 500), 1000, 500, 400, 400);
  close(panned.tx, 0);
  close(panned.ty, 0);
  const far = clampView({ s: fit.s * 4, tx: -99999, ty: -99999 }, 1000, 500, 400, 400);
  close(far.tx, 400 - 1000 * fit.s * 4);
  close(far.ty, 400 - 500 * fit.s * 4);
  close(zoomLevel(far, fit), 4);
});

test('ピンチ: 指の中点の下の点が付いてくる', () => {
  const v = { s: 1, tx: 0, ty: 0 };
  const m0 = { x: 100, y: 100 }, m1 = { x: 150, y: 120 };
  const p = pinchView(v, m0, 50, m1, 100);
  close(p.s, 2);
  const img = toImage(p, m1.x, m1.y);
  close(img.x, 100);
  close(img.y, 100);
});

const person = (id, x, y, w, h, extra = {}) => ({ id, kind: 'person', rect: { x, y, w, h }, hide: true, small: false, ...extra });

test('重なった枠では点を含む最も小さい枠。条件で絞れる。ぼかさない範囲は選ばない', () => {
  const regions = [
    person(1, 0, 0, 100, 100),
    person(2, 10, 10, 20, 20, { small: true }),
    { id: 3, kind: 'keep', rect: { x: 12, y: 12, w: 2, h: 2 }, hide: false },
  ];
  assert.equal(smallestAt(regions, 13, 13).id, 2);
  assert.equal(smallestAt(regions, 13, 13, (r) => !r.small).id, 1);
  assert.equal(smallestAt(regions, 500, 500), null);
});

test('小さい枠が密集した所のタップは、切り替えずに拡大する', () => {
  const regions = [person(1, 100, 100, 10, 25, { small: true }), person(2, 112, 100, 10, 25, { small: true }), person(3, 400, 100, 80, 200)];
  assert.deepEqual(tapDecision(regions, { x: 105, y: 110 }, { radius: 20, level: 1 }), { action: 'zoom' });
  // 拡大済みなら切り替える
  assert.deepEqual(tapDecision(regions, { x: 105, y: 110 }, { radius: 3, level: 3 }), { action: 'toggle', id: 1 });
  // 大きい人は密集していなくてもそのまま切り替える
  assert.deepEqual(tapDecision(regions, { x: 420, y: 150 }, { radius: 20, level: 1 }), { action: 'toggle', id: 3 });
  // 枠のない所
  assert.deepEqual(tapDecision(regions, { x: 900, y: 900 }, { radius: 20, level: 1 }), { action: 'none' });
});

test('小さい枠が1つだけなら拡大せずに切り替える', () => {
  const regions = [person(1, 100, 100, 10, 25, { small: true })];
  assert.deepEqual(tapDecision(regions, { x: 105, y: 110 }, { radius: 20, level: 1 }), { action: 'toggle', id: 1 });
});

test('タップで囲んでぼかした範囲を消さない（中の小さい人の間をタップしても拡大するだけ）', () => {
  const added = { id: 3, kind: 'added', rect: { x: 80, y: 80, w: 100, h: 80 }, hide: true, small: false };
  const regions = [person(1, 100, 100, 10, 25, { small: true }), person(2, 130, 100, 10, 25, { small: true }), added];
  assert.deepEqual(tapDecision(regions, { x: 120, y: 110 }, { radius: 20, level: 1 }), { action: 'zoom' });
  // 拡大後に隙間をタップしても範囲は対象にならない
  assert.deepEqual(tapDecision(regions, { x: 120, y: 110 }, { radius: 3, level: 3 }), { action: 'none' });
  // 範囲の中の人はタップで切り替えられる
  assert.deepEqual(tapDecision(regions, { x: 105, y: 110 }, { radius: 3, level: 3 }), { action: 'toggle', id: 1 });
  // 人のいない範囲だけの所
  assert.deepEqual(tapDecision([added], { x: 170, y: 150 }, { radius: 20, level: 1 }), { action: 'none' });
});

test('注視の自動の拡大: 外枠が写真の面の幅の 1/4 より狭ければ、約 1/4 になるまで拡大してその真ん中へ（上限は MAX_ZOOM）', () => {
  // 写真 2000×1500 を 400×300 の面に（fit.s = 0.2）
  const iw = 2000, ih = 1500, vw = 400, vh = 300;
  const fit = fitView(iw, ih, vw, vh);
  // 幅 200（画面で 40px < 100px）: 画面で 100px になる倍率 0.5（2.5 倍）。外枠の中心が面の真ん中
  const r = { x: 900, y: 600, w: 200, h: 300 };
  const v = focusZoom(fit, r, iw, ih, vw, vh);
  close(v.s, 0.5);
  const c = toScreen(v, r.x + r.w / 2, r.y + r.h / 2);
  close(c.x, vw / 2);
  close(c.y, vh / 2);
  close(r.w * v.s, vw * FOCUS_MIN_WIDTH);
  // 十分に広い（画面で 1/4 以上）なら null（拡大しない。見えていなければ今までどおり動かすだけ）
  assert.equal(focusZoom(fit, { x: 0, y: 0, w: 600, h: 100 }, iw, ih, vw, vh), null);
  assert.equal(focusZoom({ ...fit, s: 0.5 }, r, iw, ih, vw, vh), null, 'すでに拡大して 1/4 ある');
  // ごく小さい外枠は上限（MAX_ZOOM）で止める
  const tiny = focusZoom(fit, { x: 1000, y: 700, w: 10, h: 10 }, iw, ih, vw, vh);
  close(zoomLevel(tiny, fit), MAX_ZOOM);
  // 写真の端の外枠は、写真の外が見えないように寄せる（拡大率は同じ）
  const edge = focusZoom(fit, { x: 0, y: 0, w: 200, h: 300 }, iw, ih, vw, vh);
  close(edge.s, 0.5);
  close(edge.tx, 0);
  close(edge.ty, 0);
  // 拡大中でも狭ければ、さらに拡大する（縮小はしない）
  const z = focusZoom({ s: 0.3, tx: -100, ty: -100 }, r, iw, ih, vw, vh);
  close(z.s, 0.5);
});

test('注視の ◀▶ で移った先が今の拡大では収まらないときは、収まるまで縮める（最終レビュー M3）', () => {
  const iw = 2000, ih = 1500, vw = 400, vh = 300;
  const fit = fitView(iw, ih, vw, vh);
  // 小さいモザイクで 8 倍に拡大した後、幅 800・高さ 600 の外枠（画面で 1280×960）へ移る
  const zoomed = clampView({ s: fit.s * MAX_ZOOM, tx: 0, ty: 0 }, iw, ih, vw, vh);
  const r = { x: 600, y: 400, w: 800, h: 600 };
  const v = focusFit(zoomed, r, iw, ih, vw, vh);
  assert.ok(v && v.s < zoomed.s, '縮めない');
  // 外枠が面の FOCUS_FIT に収まり、中心が真ん中
  assert.ok(r.w * v.s <= vw * FOCUS_FIT + 1e-9 && r.h * v.s <= vh * FOCUS_FIT + 1e-9);
  const c = toScreen(v, r.x + r.w / 2, r.y + r.h / 2);
  close(c.x, vw / 2);
  close(c.y, vh / 2);
  // 高さだけはみ出すときも縮める
  const tall = { x: 900, y: 100, w: 100, h: 1300 };
  const vt = focusFit({ ...fit, s: fit.s * 2 }, tall, iw, ih, vw, vh);
  assert.ok(vt && tall.h * vt.s <= vh * FOCUS_FIT + 1e-9, '高さで縮めない');
  // 収まっていれば null（今までどおり reveal）。全体表示より小さくはしない（全体表示でも収まらない外枠は null）
  assert.equal(focusFit(zoomed, { x: 1000, y: 700, w: 20, h: 20 }, iw, ih, vw, vh), null);
  assert.equal(focusFit(fit, { x: 0, y: 0, w: 2000, h: 1500 }, iw, ih, vw, vh), null);
  const whole = focusFit({ ...fit, s: fit.s * 3 }, { x: 0, y: 0, w: 2000, h: 1500 }, iw, ih, vw, vh);
  close(whole.s, fit.s);
});

test('密集していても、十分に拡大した後は切り替える（同じ所で拡大し続けない）', () => {
  const regions = [person(1, 100, 100, 10, 25, { small: true }), person(2, 101, 100, 10, 25, { small: true })];
  assert.deepEqual(tapDecision(regions, { x: 105, y: 110 }, { radius: 20, level: 3 }), { action: 'toggle', id: 1 });
});
