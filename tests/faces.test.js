import test from 'node:test';
import assert from 'node:assert/strict';
import {
  headCrops, mergeFaces, belowZone, faceFeatures, faceClass, classifyFaces, headBoxes, facePlan, keptShape, cutRect,
  strengthAt, strengthMap, FACE_FIND, VISIBLE_MAX, MIN_PIECE, MIN_REMAIN, KEPT_SHAPE,
} from '../js/faces.js';
import {
  createState, hideRects, toggleRegion, keepInRect, addHide, removeBox, blurBoxes, moveBox, undo, pickBox, focusOrder, stepFocus,
} from '../js/editor.js';
import { applyHideRegions, hideAlphaAt, hideAlphaMap } from '../js/blur.js';
import { makePick } from '../js/classify.js';
import { describePeople } from '../js/people.js';
import { centerPx, area, containment } from '../js/geometry.js';

const W = 1000, H = 800;
const person = (rect, keep = false) => ({ rect, decision: keep ? 'keep' : 'hide', small: false });
const face = (rect, cls) => ({ rect, score: 0.9, cls });
const center = (r) => { const c = centerPx(r); return [c.x, c.y]; };
const at = (plan, r) => strengthAt(plan, ...center(r));
const nowAt = (state, r) => hideAlphaAt(hideRects(state), ...center(r), W, H);

// 自チームの子 K（ぼかさない）と、その頭にかかる後ろの人 B（ぼかす）。B の面積のうち K に入っているのは 2 割ほど
const K = { x: 300, y: 300, w: 200, h: 450 };
const B = { x: 100, y: 100, w: 700, h: 650 };
const KF = { x: 370, y: 310, w: 60, h: 70 };    // 子の顔（子の頭の位置）
const BF = { x: 420, y: 230, w: 60, h: 70 };    // 後ろの人の顔（子の四角の上）

// ---- くり抜き（Task 12） ----

test('くり抜き: 後ろの人のモザイクは、子の形（上 25% は中央 50%、その下は全幅）を除いてぼける。子の顔も体も見え、縁は子の中に入らない', () => {
  const s = createState([person(K, true), person(B)]);
  const plan = facePlan(s, [face(KF, 'own'), face(BF, 'other')], W, H);
  assert.ok(nowAt(s, KF) >= VISIBLE_MAX, '前提: くり抜く前は子の顔がぼける');
  assert.ok(at(plan, KF) < VISIBLE_MAX, '子の顔が見えない');
  assert.equal(strengthAt(plan, 400, 600), 0, '子の体');
  assert.equal(at(plan, BF), 1, '後ろの人の顔（子の四角の外）');
  // 子の頭の横（上 25% の左右 25%。後ろの人の顔が出やすい所）はぼける
  assert.equal(strengthAt(plan, 320, 340), 1);
  assert.equal(strengthAt(plan, 480, 340), 1);
  // 子の形のすぐ内側（縁の帯が届く所）も 0。形のすぐ外は 1
  const [top, body] = keptShape(K);
  assert.equal(strengthAt(plan, top.x + 1, top.y + 5), 0);
  assert.equal(strengthAt(plan, body.x + 1, body.y + 40), 0);
  assert.equal(strengthAt(plan, top.x - 1, top.y + 5), 1);
  // 子の四角の外の後ろの人の体はぼける
  assert.equal(strengthAt(plan, 270, 600), 1);
  assert.equal(strengthAt(plan, 530, 600), 1);
  // 地図と点の強さがそろう
  const map = strengthMap(plan);
  for (const [x, y] of [[top.x, top.y], [top.x - 1, top.y + 3], [body.x, 412], [body.x, 413], [body.x - 2, 460], [400, 299], [400, 301]]) {
    assert.ok(Math.abs(map[y * W + x] - strengthAt(plan, x, y)) < 1e-6, `(${x},${y})`);
  }
  // 1 つのモザイク（選ぶ・消す・数える）。外枠は元の四角、形はかけら
  const boxes = blurBoxes(s, plan);
  assert.equal(boxes.length, 1);
  assert.deepEqual(boxes[0].rect, B);
  assert.ok(boxes[0].shape.length >= 2);
  // くり抜かない計画（opts.cut = false）は今までの範囲そのもの
  assert.deepEqual(facePlan(s, [], W, H, { cut: false }).hide.map(({ of, ...r }) => r), hideRects(s));
});

test('穴の顔: 子の体の所にある後ろの人の顔は隠す（モザイクのかけら）。子の頭の位置にある自チームの色の顔は本人とみなして隠さない', () => {
  const s = createState([person(K, true), person(B)]);
  const back = { x: 330, y: 520, w: 40, h: 46 };    // 子の体の所に見える後ろの人の顔（子の頭の位置ではない）
  const plan = facePlan(s, [face(KF, 'own'), face(back, 'other')], W, H);
  assert.equal(plan.roles[0].hole, null, '子の頭の位置の顔を隠した');
  assert.equal(plan.roles[1].hole, 2);
  assert.ok(at(plan, back) >= 0.99, '穴の中の他人の顔が見える');
  assert.ok(at(plan, KF) < VISIBLE_MAX);
  // 穴の顔の範囲は、くり抜いたモザイクの形に入る（消すと一緒に消える）
  const box = blurBoxes(s, plan)[0];
  assert.ok(box.shape.some((r) => r.x <= back.x && r.x + r.w >= back.x + back.w && r.y <= back.y && r.y + r.h >= back.y + back.h));
  // 消すと穴の顔の範囲も一緒になくなる。その顔は、どの人の四角の頭の位置にも無い見えている顔になるので、四角なしの顔として
  // 別のモザイクで隠す（Task 6e からの決まり。迷ったら隠す）。それも × で消せば見える
  const fs = [face(KF, 'own'), face(back, 'other')];
  const t = removeBox(s, box.id, plan);
  const p1 = facePlan(t, fs, W, H);
  assert.equal(p1.roles[1].hole, null);
  assert.equal(p1.roles[1].orphan, true);
  const fb = blurBoxes(t, p1).find((b) => b.kind === 'face');
  assert.equal(fb.faceIndex, 1);
  assert.ok(at(facePlan(removeBox(t, fb.id, p1), fs, W, H), back) < VISIBLE_MAX);
});

test('本人とみなす顔: 子の頭の位置の顔でも、別の色（other）の顔や、頭の位置に顔が 2 つ以上あるときの自チームの色でない顔は隠す（1 つの四角に 2 人の頭）', () => {
  const s = createState([person(K, true), person(B)]);
  const opp = { x: 430, y: 320, w: 50, h: 56 };   // 子の頭の形の中にある、隣の相手の顔
  const run = (faces) => facePlan(s, faces, W, H);
  // 子の顔（own）と相手の顔（other）: 相手だけ隠す
  let plan = run([face(KF, 'own'), face(opp, 'other')]);
  assert.equal(plan.roles[0].hole, null);
  assert.equal(plan.roles[1].hole, 2);
  assert.ok(at(plan, opp) >= 0.99, '子の頭の形の中の相手の顔が見える');
  // 子の顔（own）と色の分からない顔（unknown）: 2 つあるので unknown は隠す
  plan = run([face(KF, 'own'), face(opp, 'unknown')]);
  assert.equal(plan.roles[1].hole, 2);
  // 顔が 1 つだけで unknown（白いユニフォームの子など）は本人とみなす。other は 1 つでも穴の顔として隠す
  assert.equal(run([face(KF, 'unknown')]).roles[0].hole, null);
  assert.ok(at(run([face(KF, 'unknown')]), KF) < VISIBLE_MAX);
  assert.equal(run([face(KF, 'other')]).roles[0].hole, 2);
  assert.ok(at(run([face(KF, 'other')]), KF) >= 0.99);
  // 2 つとも unknown なら両方を穴の顔として隠す（どちらが本人か分からないので、迷ったら隠す）
  plan = run([face(KF, 'unknown'), face(opp, 'unknown')]);
  assert.ok(at(plan, KF) >= 0.99 && at(plan, opp) >= 0.99);
});

test('穴の顔を隠す範囲（顔の 3 倍）とその縁は、すぐ隣の本人とみなす子の顔にかけない。隠す顔は全部隠す', () => {
  const s = createState([person(K, true), person(B)]);
  // 子の顔（own）のすぐ右に、色の分からない後ろの人の顔（子の頭の位置にあるが 2 つ目なので隠す）
  const kid = { x: 360, y: 310, w: 40, h: 46 };
  const back = { x: 425, y: 318, w: 40, h: 46 };
  const plan = facePlan(s, [face(kid, 'own'), face(back, 'unknown')], W, H);
  assert.equal(plan.roles[1].hole, 2);
  for (let y = back.y; y < back.y + back.h; y += 3) for (let x = back.x; x < back.x + back.w; x += 3) assert.equal(strengthAt(plan, x, y), 1, `隠す顔 (${x},${y})`);
  for (let y = kid.y + 1; y < kid.y + kid.h - 1; y += 3) for (let x = kid.x + 1; x < kid.x + kid.w - 1; x += 3) assert.equal(strengthAt(plan, x, y), 0, `子の顔 (${x},${y})`);
  // 子の顔の枠のすぐ外（長辺の 3 割まで。額・頬）も、隠す範囲がかからない（隠す顔の枠には重ならない所）
  assert.ok(strengthAt(plan, 410, 330) === 0, '子の顔のすぐ外に隠す範囲がかかった');
  assert.ok(strengthAt(plan, 418, 330) > 0, '前提: その外は隠す範囲（の縁）');
  // 広げた枠が隠す顔に重なるほど近いときは、広げない枠だけを外す（隠す顔は全部隠す）
  const near = { x: 405, y: 318, w: 40, h: 46 };
  const p2 = facePlan(s, [face(kid, 'own'), face(near, 'unknown')], W, H);
  for (let y = near.y; y < near.y + near.h; y += 3) for (let x = near.x; x < near.x + near.w; x += 3) assert.equal(strengthAt(p2, x, y), 1, `近い隠す顔 (${x},${y})`);
});

test('利用者がぼかすにした人の頭の位置の顔は、同じ所のぼかさない人がくり抜いても本人とみなさず隠す（利用者の「ぼかす」が勝つ）', () => {
  // 子の 2 つの検出の四角: 1 つはぼかさない（K）、もう 1 つは利用者がぼかすにした（D）。後ろの人 B が子の頭にかかる
  const D = { x: 310, y: 290, w: 190, h: 470 };
  const s0 = createState([person(K, true), person(D), person(B)]);
  const s = { ...s0, regions: s0.regions.map((r) => (r.id === 2 ? { ...r, hide: true, touched: true } : r)) };
  const plan = facePlan(s, [face(KF, 'own')], W, H);
  assert.ok(plan.roles[0].cands.includes(1) && plan.roles[0].cands.includes(2), '前提: 顔は K と D の頭の位置');
  assert.ok(at(plan, KF) >= 0.99, '利用者がぼかした人の顔が見えた');
  // 利用者がぼかしていなければ（D も自動でぼかすだけ）、本人とみなして見える
  const plan2 = facePlan(s0, [face(KF, 'own')], W, H);
  assert.equal(plan2.roles[0].hole, null);
});

test('頭の高さ（上 25% の中央 50%）は、本人の顔が見つからなくてもくり抜く（Task 12b の方針の変更）。頭の横はぼけたまま', () => {
  const s = createState([person(K, true), person(B)]);
  const head = { x: 395, y: 330 };   // 子の頭の形の中（顔の無い所）
  for (const faces of [[], [face(KF, 'own')]]) {
    const plan = facePlan(s, faces, W, H);
    assert.equal(strengthAt(plan, head.x, head.y), 0, `頭の高さ（顔 ${faces.length}）`);
    assert.equal(strengthAt(plan, 400, 600), 0, '体');
    assert.equal(strengthAt(plan, 320, 340), 1, '頭の横');
  }
});

test('8% の決まり: 浅く重なった後ろの人の、子の頭の横の小さいかけらは作らない。その所の顔は隠す', () => {
  // 子の右に大きく広がる後ろの人（面積のうち子の四角に入るのは 3 割未満）。子の頭の左（50×112.5）は 8% 未満
  const D = { x: 300, y: 300, w: 700, h: 450 };
  assert.ok(containment(D, K) < 0.3, '前提: 浅い重なり');
  const s = createState([person(K, true), person(D)]);
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');   // 子の顔（頭の高さをくり抜く）
  const plan = facePlan(s, [own], W, H);
  assert.equal(plan.parts.get(2).dropped.length, 1, '子の頭の左のかけらを作った');
  assert.ok(plan.parts.get(2).pieces.every((p) => area(p) >= MIN_PIECE * area(D)));
  // 作らなかったかけら（子の頭の横）の所の、子の頭の位置の顔でない（小さすぎて子の顔とみなさない。遠くの観客など）顔は隠す。
  // 子の頭の位置の顔（大きさが子の顔らしいもの）は本人とみなして隠さない（設計メモの決まり）
  const side = { x: 312, y: 318, w: 10, h: 12 };
  assert.equal(facePlan(s, [face({ x: 310, y: 310, w: 30, h: 34 }, 'own')], W, H).roles[0].hole, null);
  const p2 = facePlan(s, [own, face(side, 'other')], W, H);
  assert.equal(p2.roles[1].hole, 2);
  assert.ok(at(p2, side) >= 0.99);
});

test('深く重なっていてもくり抜く（Task 12b の方針の変更。自チームの子をぼかさないことを優先し、見えた相手は利用者が囲む）', () => {
  // 子とほぼ同じ四角（同じ子の別の検出の四角など）: 子の外に残るのは 8% 未満なので、そのモザイクは形が無くなる
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  const same = createState([person(K, true), person({ ...K, x: 301 })]);
  const p0 = facePlan(same, [own], W, H);
  assert.equal(strengthAt(p0, 400, 600), 0, '子とほぼ同じ四角の所で子の体がぼける');
  assert.ok(at(p0, own.rect) < VISIBLE_MAX);
  assert.equal(blurBoxes(same, p0).length, 0);
  // 子の四角の下の方に大きく入る別の人も、子の形はくり抜く（子の形の外はぼける。残りは 2 割以上）
  const opp = { x: 300, y: 480, w: 260, h: 300 };
  assert.ok(containment(opp, K) > 0.65, '前提');
  const s = createState([person(K, true), person(opp)]);
  const plan = facePlan(s, [own], W, H);
  assert.equal(strengthAt(plan, 400, 600), 0);
  assert.equal(strengthAt(plan, 545, 600), 1, '子の形の外');
});

test('くり抜いて残るかけらの合計が元の四角の 2 割未満の自動のモザイクは作らない（2026-12-09。計画とモザイクの一覧がそろう）', () => {
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  // 子の右に 40px だけはみ出す別の人: 残りは 40×300 = 元の 1/6（8% 以上なのでかけらは 1 つ残るが、合計は 2 割未満）
  const opp = { x: 300, y: 480, w: 240, h: 300 };
  const s = createState([person(K, true), person(opp)]);
  const keep = cutRect(opp, keptShape(K, H));
  const left = keep.pieces.reduce((t, p) => t + area(p), 0);
  assert.ok(keep.pieces.length >= 1 && left < MIN_REMAIN * area(opp), `前提: かけらはあるが 2 割未満 (${left / area(opp)})`);
  const plan = facePlan(s, [own], W, H);
  assert.ok(!plan.hide.some((r) => r.of === 2), 'そのモザイクのぼかす範囲が残っている');
  assert.equal(strengthAt(plan, 530, 600), 0, 'はみ出した所がぼける');
  assert.equal(blurBoxes(s, plan).length, 0, 'モザイクの一覧に残っている');
  // 作らなかった所は、計画の dropped に入る（評価のくり抜いてよい所）
  const part = plan.parts.get(2);
  assert.equal(part.pieces.length, 0);
  assert.ok(part.dropped.some((d) => d.x <= 530 && d.x + d.w >= 530 && d.y <= 600 && d.y + d.h >= 600));
  // 2 割以上残れば作る（上のテストの opp）
  const wide = createState([person(K, true), person({ ...opp, w: 260 })]);
  assert.equal(blurBoxes(wide, facePlan(wide, [own], W, H)).length, 1);
  // 囲んで足したモザイクはくり抜かないので、同じ所でも消えない
  const added = addHide(createState([person(K, true)]), opp);
  const pa = facePlan(added, [own], W, H);
  assert.equal(blurBoxes(added, pa).length, 1);
  assert.equal(strengthAt(pa, 400, 600), 1);
});

test('2 割未満で作らなかった自動のモザイクでも、ぼかさない人の形の外に中心がある顔は穴の顔として隠す（最終レビュー I1）', () => {
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  // 大部分が子と重なる相手と、頭の横から見える相手の顔
  const opp = { x: 300, y: 380, w: 200, h: 410 };
  const oppFace = face({ x: 306, y: 378, w: 40, h: 30 }, 'unknown');
  const s = createState([person(K, true), person(opp)]);
  const plan = facePlan(s, [own, oppFace], W, H);
  const part = plan.parts.get(2);
  assert.ok(part.gone, '前提: モザイクごと作らない');
  assert.equal(part.pieces.length, 0);
  assert.equal(part.faces.length, 1, '穴の顔が無い');
  assert.equal(plan.roles[1].hole, 2);
  assert.equal(at(plan, oppFace.rect), 1, '相手の顔が見える');
  assert.ok(at(plan, own.rect) < VISIBLE_MAX, '子の顔がぼける');
  assert.equal(strengthAt(plan, 400, 680), 0, '顔から離れた子の体がぼける');
  // モザイクの一覧には、顔だけの小さなモザイクとして 1 つ出る（選べて消せる）
  const boxes = blurBoxes(s, plan);
  assert.equal(boxes.length, 1);
  assert.deepEqual(boxes[0].shape, [part.faces[0].rect]);
  // 消すと顔も見える（利用者が消したモザイクは隠さない）
  const off = removeBox(s, boxes[0].id, plan);
  assert.ok(at(facePlan(off, [own, oppFace], W, H), oppFace.rect) < VISIBLE_MAX);
});

// ---- 顔だけの小さなモザイク（2 割未満で作らなかった自動のモザイクの穴の顔）の枠（2026-12-09、利用者と合意） ----
// 「ぼけて見えている所が、直す枠」: 注視の枠・選ぶ・◀▶・自動の拡大は、元の人の四角ではなく、ぼけている顔の四角で扱う
const goneScene = (faces = []) => {
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  const opp = { x: 300, y: 380, w: 200, h: 410 };
  const oppFace = face({ x: 306, y: 378, w: 40, h: 30 }, 'unknown');
  const s = createState([person(K, true), person(opp)]);
  const list = [own, oppFace, ...faces];
  return { s, opp, oppFace, list, plan: facePlan(s, list, W, H) };
};
test('作らなかったモザイクでは、ぼかさない人の頭・体・足の中に中心がある顔を隠さない', () => {
  const inside = [
    face({ x: 380, y: 370, w: 30, h: 30 }, 'unknown'),
    face({ x: 380, y: 520, w: 30, h: 30 }, 'unknown'),
    face({ x: 380, y: 760, w: 30, h: 30 }, 'unknown'),
  ];
  const { s, list, plan, oppFace } = goneScene(inside);
  const part = plan.parts.get(2);
  assert.ok(part.gone);
  assert.deepEqual(part.faces.map((f) => f.faceIndex), [1]);
  assert.deepEqual(blurBoxes(s, plan).map((b) => b.faceIndex), [1]);
  for (const f of list.slice(2)) assert.equal(at(plan, f.rect), 0);
  assert.equal(at(plan, oppFace.rect), 1);
});

const sameRect = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

test('顔だけの小さなモザイク: 一覧では顔の四角（実際にぼける範囲）を外枠にした顔のモザイクになる。選ぶ・◀▶ も顔の四角で扱う', () => {
  const { s, opp, oppFace, plan } = goneScene();
  const part = plan.parts.get(2);
  assert.ok(part.gone, '前提: モザイクごと作らない');
  const boxes = blurBoxes(s, plan);
  assert.equal(boxes.length, 1);
  const [b] = boxes;
  assert.equal(b.kind, 'face');
  assert.equal(b.id, -(1 + 1));
  assert.equal(b.faceIndex, 1);
  assert.deepEqual(b.rect, part.faces[0].rect, '外枠が人の四角のまま');
  assert.ok(!sameRect(b.rect, opp));
  assert.deepEqual(b.shape, [b.rect]);
  // 顔の上のタップで選べる。人の四角の中でも顔の四角の外（顔から離れた子の体）では選ばない
  assert.equal(pickBox(boxes, oppFace.rect.x + 20, oppFace.rect.y + 15), b.id);
  assert.equal(pickBox(boxes, 400, 680), null);
  assert.deepEqual(focusOrder(boxes), [b.id]);
  assert.equal(stepFocus(boxes, b.id, 1), b.id);
  // 保存の計画は今までどおり（顔の四角だけがぼける）。その範囲には顔の番号が付く（評価が消した範囲を数えるため）
  const mine = plan.hide.filter((r) => r.face === 1);
  assert.equal(mine.length, 1);
  assert.ok(sameRect(mine[0], part.faces[0].rect));
});

test('顔だけの小さなモザイクを動かすと、顔の四角の大きさの囲んだモザイク（くり抜かない）になる。人の四角には広がらず、隣の子はくっきり。取り消しで戻る', () => {
  const { s, oppFace, list, plan } = goneScene();
  const [b] = blurBoxes(s, plan);
  const to = { ...b.rect, x: b.rect.x + 5 };
  const s2 = moveBox(s, b.id, to, plan);
  assert.notEqual(s2, s);
  const last = s2.regions.at(-1);
  assert.equal(last.kind, 'added');
  assert.deepEqual(last.rect, to, '動かした後の大きさが顔の四角でない');
  assert.ok(s2.regions.some((r) => r.kind === 'faceoff' && r.faceIndex === 1));
  const p2 = facePlan(s2, list, W, H);
  assert.equal(at(p2, oppFace.rect), 1, '相手の顔が見える');
  // 子の体（元の相手の四角の中で、顔の四角の外）はくっきりのまま（以前は人の四角の大きさの囲んだモザイクになり、ぼけた）
  assert.equal(strengthAt(p2, 400, 680), 0);
  assert.equal(strengthAt(p2, 350, 600), 0);
  // 動かす前のぼかしは 1 つ（顔の四角）だけ。動かした後も 1 つで、選んだままにできる（id は nextId − 1）
  const after = blurBoxes(s2, p2);
  assert.equal(after.length, 1);
  assert.equal(after[0].id, s2.nextId - 1);
  assert.equal(after[0].kind, 'added');
  // 取り消し 1 回で元に戻る
  const back = undo(s2);
  assert.equal(back.regions, s.regions);
  assert.deepEqual(blurBoxes(back, facePlan(back, list, W, H)).map((x) => [x.id, x.kind]), [[b.id, 'face']]);
  // 大きさを変えても同じ（縮めた所だけ見える）
  const small = { x: b.rect.x + 20, y: b.rect.y + 20, w: b.rect.w - 40, h: b.rect.h - 40 };
  const s3 = moveBox(s, b.id, small, plan);
  assert.deepEqual(s3.regions.at(-1).rect, small);
  assert.equal(at(facePlan(s3, list, W, H), oppFace.rect), 1);
});

test('顔だけの小さなモザイクを消すと、その顔のぼかしだけがなくなる。重なる別の作らなかったモザイクが同じ顔を拾い直さない', () => {
  // 子と重なる持ち主の無い安全網（これも 2 割未満で作らない）が、同じ顔にかかる
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  const opp = { x: 300, y: 380, w: 200, h: 410 };
  const oppFace = face({ x: 306, y: 378, w: 40, h: 30 }, 'unknown');
  const s = createState([person(K, true), person(opp)], [{ rect: { x: 300, y: 380, w: 200, h: 200 }, blurH: 100 }]);
  const list = [own, oppFace];
  const plan = facePlan(s, list, W, H);
  assert.ok(plan.parts.get(2).gone && plan.parts.get(3).gone, '前提: どちらも作らない');
  const boxes = blurBoxes(s, plan);
  assert.deepEqual(boxes.map((x) => x.kind), ['face']);
  const off = removeBox(s, boxes[0].id, plan);
  const p1 = facePlan(off, list, W, H);
  assert.ok(at(p1, oppFace.rect) < VISIBLE_MAX, '消した顔がまだぼける');
  assert.equal(p1.hide.length, 0);
  assert.equal(blurBoxes(off, p1).length, 0);
  assert.equal(undo(off).regions, s.regions);
});

test('作らなかったモザイクの中に顔が 2 つあれば、顔ごとに別の小さなモザイクとして選べる。1 つを消しても、もう 1 つはぼけたまま', () => {
  const second = face({ x: 455, y: 380, w: 30, h: 30 }, 'unknown');
  const { s, oppFace, list, plan } = goneScene([second]);
  assert.equal(plan.parts.get(2).faces.length, 2, '前提: 穴の顔が 2 つ');
  const boxes = blurBoxes(s, plan);
  assert.deepEqual(boxes.map((x) => [x.kind, x.faceIndex]).sort(), [['face', 1], ['face', 2]]);
  for (const x of boxes) assert.deepEqual(x.rect, plan.parts.get(2).faces.find((f) => f.faceIndex === x.faceIndex).rect);
  assert.equal(focusOrder(boxes).length, 2);
  const one = boxes.find((x) => x.faceIndex === 2);
  assert.equal(stepFocus(boxes, one.id, 1), boxes.find((x) => x.faceIndex === 1).id);
  const off = removeBox(s, one.id, plan);
  const p1 = facePlan(off, list, W, H);
  assert.ok(at(p1, second.rect) < VISIBLE_MAX);
  assert.equal(at(p1, oppFace.rect), 1, '消していない顔が見える');
  assert.deepEqual(blurBoxes(off, p1).map((x) => x.faceIndex), [1]);
});

test('かけらが残るまとまりの穴の顔は、今までどおりそのまとまりのモザイクの形の一部（顔だけのモザイクに分けない）', () => {
  // 作らなかった相手と、その持ち主の安全網（子の外なので作る）が 1 つのまとまり
  const own = face({ x: 375, y: 305, w: 50, h: 56 }, 'own');
  const opp = { x: 300, y: 380, w: 200, h: 410 };
  const oppFace = face({ x: 306, y: 378, w: 40, h: 30 }, 'unknown');
  const s = createState([person(K, true), person(opp)], [{ rect: { x: 600, y: 100, w: 80, h: 80 }, blurH: 80, owners: [1] }]);
  const plan = facePlan(s, [own, oppFace], W, H);
  assert.ok(plan.parts.get(2).gone && !plan.parts.get(3)?.gone, '前提');
  const boxes = blurBoxes(s, plan);
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0].kind, 'auto');
  assert.deepEqual(boxes[0].ids, [2, 3]);
  assert.ok(boxes[0].shape.some((r) => sameRect(r, plan.parts.get(2).faces[0].rect)));
  // ふつうにくり抜いた相手の穴の顔も、そのモザイクの形の一部
  const s2 = createState([person(K, true), person(B)]);
  const p2 = facePlan(s2, [face(KF, 'own'), face({ x: 380, y: 500, w: 40, h: 40 }, 'unknown')], W, H);
  const b2 = blurBoxes(s2, p2);
  assert.deepEqual(b2.map((x) => x.kind), ['auto']);
  assert.equal(p2.parts.get(2).faces.length, 1);
});

test('足: くり抜く子の形は、四角の下に KEPT_SHAPE.footH だけ伸ばし、写真の下端で止める', () => {
  const [top, body] = keptShape(K, H);
  assert.equal(top.h, K.h * KEPT_SHAPE.headH);
  assert.equal(body.y + body.h, Math.min(H, K.y + K.h * (1 + KEPT_SHAPE.footH)));
  const low = { x: 0, y: 700, w: 50, h: 90 };
  const [, b2] = keptShape(low, 760);
  assert.equal(b2.y + b2.h, 760, '写真の下端で止めない');
  // 子の四角の下にはみ出した足の所も、後ろの人のモザイクをくり抜く。伸ばした先より下はぼける
  const kid = { x: 300, y: 100, w: 100, h: 300 };
  const back = { x: 200, y: 50, w: 400, h: 700 };
  const s = createState([person(kid, true), person(back)]);
  const plan = facePlan(s, [], W, H);
  const foot = kid.y + kid.h * (1 + KEPT_SHAPE.footH);
  assert.equal(strengthAt(plan, 350, kid.y + kid.h + 2), 0, '四角のすぐ下の足がぼける');
  assert.equal(strengthAt(plan, 350, foot - 2), 0);
  assert.equal(strengthAt(plan, 350, foot + 40), 1, '伸ばした先より下が見える');
});

test('cutRect: かけらは残りの中の極大の四角で、元の面積の 8% 以上。上に少し伸びた四角は、頭の横を縦長のかけらで残す', () => {
  const k = { x: 0, y: 100, w: 100, h: 400 };
  const shapes = keptShape(k);
  // 子の四角の上に 50 伸びた四角（頭の横だけを切ると 25×100 = 2500 で 2500 / 45000 = 5.6% だが、上の帯の高さまで
  // 縦に伸ばせば 25×150 = 3750 で 8.3% になって残る）
  const h = { x: 0, y: 50, w: 100, h: 450 };
  const { pieces, dropped } = cutRect(h, shapes);
  for (const p of pieces) assert.ok(area(p) >= MIN_PIECE * area(h));
  const inPiece = (x, y) => pieces.some((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
  assert.ok(inPiece(10, 150) && inPiece(90, 150), '頭の横を捨てた');
  assert.ok(inPiece(50, 80), '上の帯を捨てた');
  assert.equal(dropped.length, 0);
  assert.ok(!inPiece(50, 300) && !inPiece(50, 120), '子の形をぼかす');
  // 重ならなければ元のまま
  assert.deepEqual(cutRect({ x: 500, y: 0, w: 10, h: 10 }, shapes), { pieces: [{ x: 500, y: 0, w: 10, h: 10 }], dropped: [], cut: false });
});

test('くり抜かないもの: 囲んで足したモザイク、利用者がぼかすにした人。× で消した人はくり抜く側にもならない', () => {
  const s0 = createState([person(K, true), person(B)]);
  // 囲んだ範囲（写真 NG の子をわざと囲んだとき）は子の上でもぼける
  const s1 = addHide(s0, { x: 320, y: 400, w: 100, h: 100 });
  assert.equal(strengthAt(facePlan(s1, [], W, H), 370, 450), 1);
  // 利用者がぼかすにした人（hide かつ touched）はくり抜かない
  const s2 = toggleRegion(toggleRegion(s0, 2), 2);
  assert.equal(s2.regions[1].hide && s2.regions[1].touched, true);
  assert.equal(strengthAt(facePlan(s2, [], W, H), 400, 600), 1);
  // 子を × で消した（removed）後は、後ろの人をくり抜かない
  const kidBox = createState([person(K), person(B)]);   // 子もぼかすにして × で消す
  const t = removeBox(kidBox, 1, facePlan(kidBox, [], W, H));
  assert.equal(t.regions[0].removed, true);
  assert.equal(strengthAt(facePlan(t, [], W, H), 400, 600), 1);
});

test('顔の検出が無い写真（faces が null）でもくり抜く（頭は頭の幅）。穴の顔・四角なしの顔は無い（Task 12c I-4）', () => {
  const s0 = createState([person(K, true), person(B)]);
  const plan = facePlan(s0, null, W, H);
  assert.equal(plan.cutters.length, 1);
  assert.equal(strengthAt(plan, 400, 600), 0, '体をくり抜かない');
  assert.equal(strengthAt(plan, K.x + K.w / 2, K.y + 5), 0, '頭の幅をくり抜かない');
  assert.equal(strengthAt(plan, K.x + 5, K.y + 5), 1, '頭の横をくり抜いた');
  assert.equal(plan.faces.length, 0);
  assert.equal(plan.orphans.length, 0);
  assert.ok([...plan.parts.values()].every((p) => p.faces.length === 0));
  // 顔の検出があるときと同じ形（顔が 0 個のとき）
  assert.deepEqual(plan.hide, facePlan(s0, [], W, H).hide);
});

test('くり抜く人の安全網（持ち主がぼかさない）はぼけない。持ち主なしの安全網はくり抜かれる', () => {
  const guard = { rect: { x: 360, y: 280, w: 80, h: 60 }, blurH: 400 };
  const own = createState([person(K, true), person(B)], [{ ...guard, owners: [0] }]);
  assert.equal(strengthAt(facePlan(own, [face(KF, 'own')], W, H), 400, 320), 0);
  // 持ち主なしの安全網: 子の四角に浅くかかるもの（上に大きくはみ出す）も、大部分が子の四角に入るものもくり抜かれる
  const tall = { rect: { x: 360, y: 200, w: 80, h: 120 }, blurH: 400 };
  const free = createState([person(K, true), person(B)], [{ ...tall, owners: [] }]);
  const plan = facePlan(free, [face(KF, 'own')], W, H);
  assert.equal(strengthAt(plan, 400, 315), 0, '子の頭の上にかかる安全網がくり抜かれない');
  assert.equal(strengthAt(plan, 400, 290), 1, '子の四角の上のはみ出しはぼける');
  const deep = createState([person(K, true), person(B)], [{ ...guard, owners: [] }]);
  assert.equal(strengthAt(facePlan(deep, [face(KF, 'own')], W, H), 400, 320), 0, '子の四角に大部分が入る安全網で、子の頭がぼける');
});

// ---- 優先の順・縁（Task 8b。くり抜きと一緒でも同じ） ----
test('優先の順（Task 8b）: 利用者の［ぼかす］＞ 利用者の［ぼかさない］の範囲 ＞ 自動のぼかし。表示・保存・点の強さ・地図がそろう', () => {
  const s0 = createState([person(K, true), person(B)]);
  const faces = [face(KF, 'own'), face(BF, 'other')];
  // 後ろの人（自動でぼかしている）の顔 BF を囲んで［ぼかさない］ → 外れて見える
  const area = { x: 400, y: 200, w: 120, h: 130 };
  const k1 = keepInRect(s0, area);
  const p1 = facePlan(k1, faces, W, H);
  assert.ok(at(p1, BF) < VISIBLE_MAX, '利用者が外した他人の顔は見える');
  // 範囲の外の後ろの人の体（子の外）はぼけたまま
  assert.equal(strengthAt(p1, 270, 700), 1);
  // 利用者の［ぼかす］の範囲は、ぼかさない範囲に重なっても勝つ（縁の帯もそのまま）
  const k2 = addHide(k1, { x: 430, y: 220, w: 40, h: 40 });
  const p2 = facePlan(k2, faces, W, H);
  assert.equal(strengthAt(p2, 450, 240), 1);
  assert.ok(strengthAt(p2, 470, 240) > 0, '縁の帯');
  assert.equal(strengthAt(p2, 510, 320), 0, 'ぼかす範囲の外のぼかさない範囲は外れたまま');
  // 利用者がタップでぼかした人（hide かつ touched）も、ぼかさない範囲に勝つ（写真NGの人をぼかしたのに範囲の中だけ写らない）
  const tappedHide = toggleRegion(toggleRegion(k1, 2), 2);
  assert.equal(tappedHide.regions[1].hide, true);
  const p3 = facePlan(tappedHide, faces, W, H);
  assert.equal(at(p3, BF), 1, '利用者がぼかした人はぼかさない範囲の中でもぼける');
  // 表示・保存の画素も同じ優先（applyHideRegions）。地図（strengthMap）と点の強さ（strengthAt）がそろう
  const img = { data: new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 11) * 23), width: W, height: H };
  for (const [st, plan] of [[k1, p1], [k2, p2], [tappedHide, p3]]) {
    const out = applyHideRegions(img, plan.hide, plan.keep);
    const map = strengthMap(plan);
    for (const [x, y] of [[450, 240], [470, 240], [510, 320], [270, 700], [405, 205], [399, 205], [400, 600], [349, 330]]) {
      assert.ok(Math.abs(map[y * W + x] - strengthAt(plan, x, y)) < 1e-6, `地図と点 (${x},${y})`);
      const same = [0, 1, 2].every((c) => out.data[(y * W + x) * 4 + c] === img.data[(y * W + x) * 4 + c]);
      if (map[y * W + x] === 0) assert.ok(same, `強さ 0 は元の写真 (${x},${y})`);
      if (map[y * W + x] === 1) assert.ok(!same, `強さ 1 はぼけている (${x},${y})`);
    }
    assert.ok(st);
  }
});

test('ぼかさない範囲の縁: 点の強さ（strengthAt）は保存・地図と同じ画素の四角（端を四捨五入、右・下の端は含まない）', () => {
  const s = createState([person(B)]);
  // 端が小数のぼかさない範囲。保存の画素の四角は x 260〜290（290 は含まない）、y 601〜631
  const ex = keepInRect(s, { x: 259.6, y: 600.6, w: 30.3, h: 30.2 });
  const plan = facePlan(ex, [], W, H);
  const map = strengthMap(plan);
  for (const [x, y] of [[259, 610], [260, 610], [289, 610], [290, 610], [270, 600], [270, 601], [270, 630], [270, 631]]) {
    assert.equal(strengthAt(plan, x, y), map[y * W + x], `(${x}, ${y})`);
  }
  assert.equal(strengthAt(plan, 260, 610), 0);
  assert.equal(strengthAt(plan, 290, 610), 1, '右の端の画素は保存でもぼける');
  assert.equal(strengthAt(plan, 259, 610), 1);
  // 小数の点（顔のアップの塗り）は、その点を含む画素で決める
  assert.equal(strengthAt(plan, 289.9, 610.5), 0);
  assert.equal(strengthAt(plan, 290.1, 610.5), 1);
  // 保存の画像（applyHideRegions）でも同じ画素だけが元の写真のまま
  const img = { data: new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 7) * 30), width: W, height: H };
  const out = applyHideRegions(img, plan.hide, plan.keep);
  const kept = (x, y) => [0, 1, 2].every((c) => out.data[(y * W + x) * 4 + c] === img.data[(y * W + x) * 4 + c]);
  assert.equal(kept(260, 610), true);
  assert.equal(kept(289, 630), true);
  assert.equal(kept(290, 610), false);
  assert.equal(kept(270, 631), false);
});

test('四角なしの顔: 今見えていて、どの四角の頭の位置にも無く、自チームの色でない顔は隠す', () => {
  const lone = { x: 800, y: 100, w: 40, h: 46 };
  const s = createState([person(K, true)]);
  for (const [cls, hidden] of [['other', true], ['unknown', true], ['own', false]]) {
    const plan = facePlan(s, [face(lone, cls)], W, H);
    assert.equal(plan.roles[0].orphan, hidden, cls);
    assert.equal(at(plan, lone) >= VISIBLE_MAX, hidden, cls);
  }
  // もともとぼけている顔は対象外（範囲を増やさない）
  const hid = addHide(s, { x: 780, y: 80, w: 80, h: 90 });
  assert.equal(facePlan(hid, [face(lone, 'other')], W, H).roles[0].orphan, false);
});

test('顔の下の色: 自チームの色・別のはっきりした色・不明（白）。チームの色が無ければ自チームの色は無い', () => {
  const FLOOR = [181, 122, 67], SKIN = [240, 200, 160];
  const kinds = { teamA: [20, 120, 60], other: [225, 230, 40], white: [235, 235, 235] };   // 合成の色
  const SW = 600, SH = 400;
  const data = new Uint8ClampedArray(SW * SH * 4);
  const put = (x, y, c) => data.set([...c, 255], (y * SW + x) * 4);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) put(x, y, FLOOR);
  const rects = Object.keys(kinds).map((_, i) => ({ x: 20 + i * 150, y: 50, w: 100, h: 300 }));
  Object.values(kinds).forEach((c, i) => {
    const r = rects[i];
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const fy = y / r.h, fx = x / r.w;
      put(r.x + x, r.y + y, fy < 0.15 ? (fx > 0.3 && fx < 0.7 ? SKIN : FLOOR) : fy < 0.6 ? c : [15, 15, 18]);
    }
  });
  const img = { data, width: SW, height: SH };
  const { dets, scene } = describePeople(img, rects.map((rect) => ({ rect, score: 1 })), 1);
  const faceRects = rects.map((r) => ({ x: r.x + 30, y: r.y, w: 40, h: 45 }));
  const fs = faceRects.map((rect) => ({ rect, score: 0.9, ...faceFeatures(img, belowZone(rect, SW, SH), scene.vivid) }));
  const g = dets[0];
  const team = { picks: [makePick(img, g.rect, g.rect.x + 50, g.rect.y + 90, g, scene)], rule: 'mark' };
  assert.deepEqual(fs.map((f) => faceClass(f, team)), ['own', 'other', 'unknown']);
  assert.deepEqual(classifyFaces(fs, null).map((f) => f.cls), ['other', 'other', 'unknown'], 'チームの色が無ければ自チームの色は無い');
  assert.equal(faceClass({ rect: faceRects[0], mark: null, torsoSig: null, vivid: 0 }, team), 'unknown');
});

test('顔の検出の切り出しと統合: 頭の 2 段の正方形（最小の辺は作業用画像の画素）、低い点数と重なりを捨てる', () => {
  const r = { x: 100, y: 100, w: 50, h: 100 };
  const [a, b] = headCrops([r], 4000, 3000, 0.4);
  assert.equal(a.w, FACE_FIND.minSide / 0.4);
  assert.equal(b.w, (FACE_FIND.minSide / 0.4) * 0.6);
  assert.ok(Math.abs(a.x + a.w / 2 - 125) < 1e-9 && Math.abs(a.y + a.h / 2 - 115) < 1e-9);
  const [c] = headCrops([{ x: 0, y: 0, w: 400, h: 900 }], 1000, 800, 1);
  assert.equal(c.w, 400);
  assert.ok(c.x >= 0 && c.y >= 0);
  const f = (x, score) => ({ rect: { x, y: 0, w: 20, h: 20 }, score });
  assert.deepEqual(mergeFaces([f(0, 0.9), f(2, 0.8), f(100, 0.4), f(200, 0.7)]).map((q) => q.rect.x), [0, 200]);
  // 重複の基準ちょうど（IoU 0.3・含まれる割合 0.6）は重複にしない（>。候補の overlapsOther は ≥）
  const at = (rect, score) => ({ rect, score });
  assert.equal(mergeFaces([at({ x: 0, y: 0, w: 13, h: 5 }, 0.9), at({ x: 7, y: 0, w: 13, h: 5 }, 0.8)]).length, 2);
  assert.equal(mergeFaces([at({ x: 0, y: 0, w: 10, h: 10 }, 0.9), at({ x: 0, y: 0, w: 100, h: 6 }, 0.8)]).length, 2);
  assert.equal(mergeFaces([at({ x: 0, y: 0, w: 13, h: 5 }, 0.9), at({ x: 6, y: 0, w: 13, h: 5 }, 0.8)]).length, 1);
  assert.deepEqual(headBoxes({ x: 120, y: 100, w: 10, h: 12 }, [{ rect: r }, { rect: { x: 0, y: 300, w: 50, h: 100 } }]).length, 1);
});
