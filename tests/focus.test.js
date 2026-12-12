// 注視（Task 10）: ◀▶ の並び・消した後の移り先・足すボタンの四角・「自分で囲む」の道の状態
import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../js/editor.js';
import { visibleRect, fitView, zoomAt } from '../js/viewport.js';

const P = (x, y, w, h, decision = 'hide') => ({ rect: { x, y, w, h }, decision, small: false, teamScore: null, torsoSig: [1, 0], bodySig: [1, 0] });
const B = (id, x, y, w, h) => ({ id, kind: 'auto', rect: { x, y, w, h }, ids: [id] });

test('注視の並びは面積の大きい順（同じ面積なら id の小さい順）。◀▶ は端で反対の端に回る', () => {
  const boxes = [B(1, 0, 0, 10, 10), B(2, 0, 0, 30, 30), B(3, 0, 0, 20, 20), B(4, 50, 0, 20, 20)];
  assert.deepEqual(e.focusOrder(boxes), [2, 3, 4, 1]);
  assert.equal(e.stepFocus(boxes, 2, 1), 3);
  assert.equal(e.stepFocus(boxes, 3, 1), 4);
  assert.equal(e.stepFocus(boxes, 1, 1), 2);
  assert.equal(e.stepFocus(boxes, 2, -1), 1);
  assert.equal(e.stepFocus(boxes, 99, 1), 2);
  assert.equal(e.stepFocus([], 1, 1), null);
});

test('実際の状態の四角でも並びは面積の大きい順（囲んだ範囲も入る）', () => {
  let s = e.createState([P(0, 0, 100, 300), P(400, 0, 50, 100)]);
  s = e.addHide(s, { x: 600, y: 0, w: 80, h: 200 });
  assert.deepEqual(e.focusOrder(e.blurBoxes(s)), [1, s.nextId - 1, 2]);
});

test('消した後: 消した所にぼかしが残っていれば、そこにいちばん広くかかる四角を注視（重なりの知らせ）', () => {
  const before = [B(1, 0, 0, 100, 300), B(2, 50, 0, 100, 300), B(3, 400, 0, 200, 400)];
  const after = [B(2, 50, 0, 100, 300), B(3, 400, 0, 200, 400)];
  // 消した人の顔（0〜100 の上の方）に 2 がかかっている
  assert.deepEqual(e.focusAfterRemove(before, 1, after, [{ x: 20, y: 0, w: 60, h: 60 }]), { id: 2, overlap: true });
  // 残っていると言われても、どの四角もかからなければ並びの次
  assert.deepEqual(e.focusAfterRemove(before, 1, after, [{ x: 900, y: 900, w: 10, h: 10 }]), { id: 2, overlap: false });
});

test('消した後: 残っていなければ、消す前の並びの次（面積の大きい順で次、端は最初に回る）', () => {
  const before = [B(1, 0, 0, 100, 300), B(2, 200, 0, 50, 100), B(3, 400, 0, 200, 400)];   // 並び 3, 1, 2
  assert.deepEqual(e.focusAfterRemove(before, 1, [B(2, 200, 0, 50, 100), B(3, 400, 0, 200, 400)], null), { id: 2, overlap: false });
  assert.deepEqual(e.focusAfterRemove(before, 2, [B(1, 0, 0, 100, 300), B(3, 400, 0, 200, 400)], null), { id: 3, overlap: false });
  // 次の四角も一緒に消えたら、その次
  assert.deepEqual(e.focusAfterRemove(before, 3, [B(2, 200, 0, 50, 100)], null), { id: 2, overlap: false });
  // 消す前に無かった四角だけが残ったら（顔を隠す範囲が新しくできたなど）、消した後の並びの最初
  assert.deepEqual(e.focusAfterRemove([B(1, 0, 0, 10, 10)], 1, [{ id: -3, kind: 'face', rect: { x: 0, y: 0, w: 5, h: 5 }, ids: [] }], null), { id: -3, overlap: false });
});

test('消した後: 0 個になったら null（ふだんに戻る）', () => {
  assert.equal(e.focusAfterRemove([B(1, 0, 0, 10, 10)], 1, [], null), null);
  assert.equal(e.focusAfterRemove([B(1, 0, 0, 10, 10)], 1, [], [{ x: 0, y: 0, w: 10, h: 10 }]), null);
});

test('消した後の移り先を、removeBox の前後の四角で決める（消した人の次の四角へ）', () => {
  let s = e.createState([P(0, 0, 100, 300), P(400, 0, 80, 200), P(800, 0, 50, 100)]);
  const before = e.blurBoxes(s);
  s = e.removeBox(s, 1);
  const after = e.blurBoxes(s);
  assert.deepEqual(after.map((b) => b.id), [2, 3]);
  assert.deepEqual(e.focusAfterRemove(before, 1, after, null), { id: 2, overlap: false });
});

test('足すボタンの四角: 見えている範囲の中央に、見えている幅の 1/5・縦横比 1:2.4', () => {
  const r = e.addRectIn({ x: 0, y: 0, w: 1000, h: 800 });
  assert.equal(r.w, 200);
  assert.ok(Math.abs(r.h - 480) < 1e-9);
  assert.ok(Math.abs(r.x + r.w / 2 - 500) < 1e-9 && Math.abs(r.y + r.h / 2 - 400) < 1e-9);
  // 横に長い見えている範囲では、高さに収まるように縦横比のまま縮める
  const t = e.addRectIn({ x: 100, y: 50, w: 2000, h: 600 });
  assert.equal(t.h, 600);
  assert.ok(Math.abs(t.w - 250) < 1e-9);
  assert.ok(Math.abs(t.x + t.w / 2 - 1100) < 1e-9 && t.y === 50);
});

test('足すボタンの四角: 拡大中は、見えている所（写真の座標）に合わせる', () => {
  const iw = 4000, ih = 3000, vw = 390, vh = 430;
  const fit = fitView(iw, ih, vw, vh);
  const all = visibleRect(fit, vw, vh, iw, ih);
  assert.ok(Math.abs(all.x) < 1e-6 && Math.abs(all.w - iw) < 1e-6 && Math.abs(all.h - ih) < 1e-6);   // 写真の外は含めない
  const r0 = e.addRectIn(all);
  assert.ok(Math.abs(r0.w - 800) < 1e-6 && Math.abs(r0.h - 1920) < 1e-6);
  // 左上の所を 4 倍に拡大: 見えているのはその所だけ。四角はその中央に、その幅の 1/5
  const z = zoomAt(fit, 4, 0, fit.ty);
  const vis = visibleRect(z, vw, vh, iw, ih);
  assert.ok(vis.w < iw / 3.9 && vis.w > iw / 4.1, `見えている幅 ${vis.w}`);
  const r = e.addRectIn(vis);
  assert.ok(Math.abs(r.w - vis.w / 5) < 1e-6 || Math.abs(r.h - vis.h) < 1e-6);
  assert.ok(r.x >= vis.x && r.y >= vis.y && r.x + r.w <= vis.x + vis.w + 1e-6 && r.y + r.h <= vis.y + vis.h + 1e-6);
  assert.ok(Math.abs(r.x + r.w / 2 - (vis.x + vis.w / 2)) < 1e-6 && Math.abs(r.y + r.h / 2 - (vis.y + vis.h / 2)) < 1e-6);
  // 足した四角は囲んだ範囲（'added'）で、取り消し 1 回で戻る
  const s0 = e.emptyState();
  const s1 = e.addHide(s0, r);
  assert.equal(s1.regions.length, 1);
  assert.equal(s1.regions[0].kind, 'added');
  assert.equal(e.undo(s1).regions.length, 0);
});

test('「自分で囲む」の道の状態: 自動のぼかしが 0（人・安全網・ぼかす範囲・ぼかしの四角が無い）。囲んだ所だけぼかす', () => {
  const s = e.emptyState();
  assert.equal(s.regions.length, 0);
  assert.equal(e.hideRects(s).length, 0);
  assert.equal(e.blurBoxes(s).length, 0);
  const s1 = e.addHide(s, { x: 10, y: 10, w: 100, h: 240 });
  assert.equal(e.hideRects(s1).length, 1);
  assert.deepEqual(e.blurBoxes(s1).map((b) => b.kind), ['added']);
});
