// ぼかしの四角（Task 9）: まとめ方・選び方・× と移動の状態の変化と取り消し
import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../js/editor.js';
import { facePlan, strengthAt, strengthMap, stillBlurred, faceCenterBlurred, VISIBLE_MAX } from '../js/faces.js';
import { faceRect } from '../js/geometry.js';
import { hideAlphaMap } from '../js/blur.js';

const P = (x, y, w, h, decision = 'hide') => ({ rect: { x, y, w, h }, decision, small: false, teamScore: null, torsoSig: [1, 0], bodySig: [1, 0] });
const plain = (rects) => rects.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
const inAny = (rects, x, y) => rects.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

test('同じ人の枠（入れ子で顔の位置が同じ・IoU が高い）は 1 つの四角にまとまり、四角は外接矩形', () => {
  const s = e.createState([P(0, 0, 100, 300), P(5, 5, 90, 280), P(400, 0, 100, 300), P(410, 0, 100, 300)]);
  const boxes = e.blurBoxes(s);
  assert.equal(boxes.length, 2);
  assert.deepEqual(boxes.map((b) => b.ids), [[1, 2], [3, 4]]);
  assert.deepEqual(boxes[0].rect, { x: 0, y: 0, w: 100, h: 300 });
  assert.deepEqual(boxes[1].rect, { x: 400, y: 0, w: 110, h: 300 });
  assert.equal(boxes[0].kind, 'auto');
  assert.equal(boxes[0].id, 1);
});

test('別の人どうしは、少し重なっていてもまとめない（体の中の別の人も）', () => {
  const s = e.createState([
    P(0, 0, 100, 300), P(80, 0, 100, 300),   // 横に並んで少し重なる
    P(300, 0, 200, 400), P(400, 200, 90, 180), // 大きい枠の下のほうにいる別の人（顔の位置が違う）
  ]);
  assert.deepEqual(e.blurBoxes(s).map((b) => b.ids), [[1], [2], [3], [4]]);
});

test('まとめても、ぼける範囲は構成する枠それぞれのまま（外接矩形でぼかさない）', () => {
  const s = e.createState([P(0, 0, 100, 300), P(15, 15, 100, 300)]);
  const [box] = e.blurBoxes(s);
  assert.deepEqual(box.ids, [1, 2]);
  assert.deepEqual(box.rect, { x: 0, y: 0, w: 115, h: 315 });
  const hide = e.hideRects(s);
  assert.deepEqual(plain(hide), [{ x: 0, y: 0, w: 100, h: 300 }, { x: 15, y: 15, w: 100, h: 300 }]);
  // 外接矩形の中でも、どちらの枠にも入らない角はぼけない
  assert.equal(inAny(hide, 110, 5), false);
  assert.equal(inAny(hide, 5, 310), false);
});

test('ぼかさない人は四角にしない。安全網は持ち主（ぼかす人）とまとめ、持ち主の無い安全網は 1 つの四角。囲んだ範囲はまとめない', () => {
  const s0 = e.createState(
    [P(0, 0, 100, 300), P(200, 0, 100, 300, 'keep')],
    [
      { rect: { x: 0, y: -20, w: 100, h: 20 }, owners: [0] },    // 1 人目の頭のはみ出し
      { rect: { x: 200, y: -20, w: 100, h: 20 }, owners: [1] },  // ぼかさない人の頭のはみ出し（ぼけない）
      { rect: { x: 500, y: 0, w: 40, h: 40 } },                  // 持ち主なし（いつもぼかす）
    ],
  );
  const s = e.addHide(s0, { x: 0, y: 0, w: 100, h: 300 });       // 1 人目とぴったり同じ所を囲んでも別の四角
  const boxes = e.blurBoxes(s);
  assert.deepEqual(boxes.map((b) => [b.id, b.kind, b.ids]), [[1, 'auto', [1, 3]], [5, 'auto', [5]], [6, 'added', [6]]]);
  assert.deepEqual(boxes[0].rect, { x: 0, y: -20, w: 100, h: 320 });
  assert.ok(!boxes.some((b) => b.ids.includes(2) || b.ids.includes(4)));
  assert.equal(e.blurBoxes(s), boxes, '同じ状態なら同じ結果を使い回す');
});

test('選ぶ: 点の下のいちばん小さい四角。同じ所をもう一度タップすると次に大きい四角へ巡回する。何も無ければ null', () => {
  const boxes = [
    { id: 1, rect: { x: 0, y: 0, w: 300, h: 300 } },
    { id: 7, rect: { x: 50, y: 50, w: 50, h: 50 } },
    { id: 4, rect: { x: 40, y: 40, w: 100, h: 100 } },
    { id: 9, rect: { x: 500, y: 500, w: 10, h: 10 } },
  ];
  assert.equal(e.pickBox(boxes, 60, 60), 7);
  assert.equal(e.pickBox(boxes, 60, 60, { currentId: 7, again: true }), 4);
  assert.equal(e.pickBox(boxes, 60, 60, { currentId: 4, again: true }), 1);
  assert.equal(e.pickBox(boxes, 60, 60, { currentId: 1, again: true }), 7, 'いちばん大きい次は小さいものに戻る');
  assert.equal(e.pickBox(boxes, 60, 60, { currentId: 4, again: false }), 7, '別の所のタップは小さいものから');
  assert.equal(e.pickBox(boxes, 60, 60, { currentId: 9, again: true }), 7, '選んでいる四角が点の下に無ければ小さいもの');
  assert.equal(e.pickBox(boxes, 400, 400), null);
  assert.equal(e.pickBox(boxes, 498, 505), null);
  assert.equal(e.pickBox(boxes, 498, 505, { pad: 3 }), 9, '指の幅（pad）だけ広げて見る');
});

test('×: まとまりの全員をぼかさない（触った）にし、安全網・囲んだ範囲は消す。ほかの四角はそのまま。取り消し 1 回で戻る', () => {
  const s0 = e.createState(
    [P(0, 0, 100, 300), P(5, 5, 90, 280), P(80, 0, 100, 300)],
    [{ rect: { x: 0, y: -20, w: 100, h: 20 }, owners: [0] }],
  );
  const s1 = e.addHide(s0, { x: 600, y: 0, w: 50, h: 50 });
  const s2 = e.removeBox(s1, 1);
  const byId = new Map(s2.regions.map((r) => [r.id, r]));
  assert.equal(byId.get(1).hide, false);
  assert.equal(byId.get(1).touched, true);
  assert.equal(byId.get(2).hide, false);
  assert.equal(byId.get(2).touched, true);
  assert.equal(byId.has(4), false, '安全網は消える');
  assert.equal(byId.get(3).hide, true, '少し重なる別の人はぼけたまま');
  assert.equal(byId.get(5).kind, 'added', '別の囲んだ範囲はそのまま');
  assert.deepEqual(e.blurBoxes(s2).map((b) => b.ids), [[3], [5]]);
  // 隣の人の枠が重なる所はぼけたまま
  assert.ok(inAny(e.hideRects(s2), 90, 100));
  assert.equal(e.undo(s2).regions, s1.regions);
  // 囲んだ範囲の × は範囲を消す
  const s3 = e.removeBox(s1, 5);
  assert.equal(s3.regions.some((r) => r.id === 5), false);
  assert.equal(e.undo(s3).regions, s1.regions);
  assert.equal(e.removeBox(s1, 99), s1, '無い四角なら何もしない');
  assert.equal(e.removeBox(s1, 2), s1, 'まとまりの代表でない id は四角の id ではない');
});

test('移動・大きさの変更: 自動の四角は × と同じにして、新しい外枠の自動のモザイク（moved）を 1 つ足す。2 回目からは形だけ変える。囲んだ範囲は形だけ変える。取り消し 1 回で戻る（Task 12）', () => {
  const s0 = e.createState([P(0, 0, 100, 300), P(5, 5, 90, 280)], [{ rect: { x: 0, y: -20, w: 100, h: 20 }, owners: [0] }]);
  const id = s0.nextId;
  const rect = { x: 30, y: -20, w: 60, h: 120 };
  const s1 = e.moveBox(s0, 1, rect);
  assert.equal(s1.nextId, id + 1);
  const moved = s1.regions.find((r) => r.id === id);
  assert.equal(moved.kind, 'moved');
  assert.deepEqual(moved.rect, rect);
  assert.ok(s1.regions.filter((r) => r.kind === 'person').every((r) => !r.hide && r.touched && r.removed));
  assert.equal(s1.regions.some((r) => r.kind === 'guard'), false);
  assert.deepEqual(e.blurBoxes(s1).map((b) => [b.id, b.kind]), [[id, 'auto']]);
  // 動かした自動のモザイクは自動のまま（くり抜かれる。利用者の［ぼかす］ではない）で、人と同じ式
  assert.deepEqual(e.hideRects(s1), [rect]);
  assert.equal(e.undo(s1).regions, s0.regions);
  // 動かしたモザイクをもう一度動かすと、id のまま形だけ変わる
  const rect1 = { x: 20, y: 0, w: 80, h: 140 };
  const s1b = e.moveBox(s1, id, rect1);
  assert.equal(s1b.nextId, s1.nextId);
  assert.deepEqual(s1b.regions.find((r) => r.id === id).rect, rect1);
  // × で消すと消える
  assert.equal(e.removeBox(s1b, id).regions.some((r) => r.id === id), false);
  // 囲んだ範囲は id のまま形だけ変わる
  const s1a = e.addHide(s0, { x: 300, y: 0, w: 50, h: 50 });
  const aid = s1a.nextId - 1;
  const rect2 = { x: 40, y: 0, w: 30, h: 30 };
  const s2 = e.moveBox(s1a, aid, rect2);
  assert.deepEqual(s2.regions.find((r) => r.id === aid).rect, rect2);
  assert.equal(s2.regions.find((r) => r.id === aid).kind, 'added');
  assert.equal(s2.nextId, s1a.nextId);
  assert.equal(e.undo(s2).regions, s1a.regions);
  // 同じ形・小さすぎる・無い四角は何もしない
  assert.equal(e.moveBox(s0, 1, e.blurBoxes(s0)[0].rect), s0);
  assert.equal(e.moveBox(s0, 1, { x: 0, y: 0, w: 2, h: 50 }), s0);
  assert.equal(e.moveBox(s0, 42, rect), s0);
});

test('前後に並んだ別の人は、体の四角の IoU が 0.6 以上でも、顔の付近が重ならなければまとめない（fix round 1 I-3）', () => {
  // 後ろの人と、その前に立つ背の低い人（体の四角の IoU 0.64、顔の付近の IoU 0.09）
  const s = e.createState([P(0, 0, 100, 300), P(0, 90, 100, 240)]);
  assert.ok(e.blurBoxes(s).length === 2, JSON.stringify(e.blurBoxes(s).map((b) => b.ids)));
  // × で後ろの人を消しても、前の人はぼけたまま
  const t = e.removeBox(s, 1);
  assert.equal(t.regions.find((r) => r.id === 2).hide, true);
});

test('つながりでたどってまとめない: A と B、B と C が同じでも、A と C の顔が違えば 3 つを 1 つにしない（fix round 1 I-3）', () => {
  const s = e.createState([P(0, 0, 100, 300), P(0, 40, 100, 300), P(0, 80, 100, 300)]);
  const groups = e.blurBoxes(s).map((b) => b.ids);
  assert.equal(groups.length, 2, JSON.stringify(groups));
  assert.ok(!groups.some((g) => g.includes(1) && g.includes(3)), `A と C が同じ四角 ${JSON.stringify(groups)}`);
  assert.deepEqual(groups, [[1, 2], [3]]);
});

test('持ち主の安全網は、持ち主のうち 1 人がまだぼけていれば × で消さない（その人の頭のはみ出しとして残す）', () => {
  // 別の四角の 2 人を持ち主にする安全網（2 人は顔の位置が違うのでまとまらない）
  const s = e.createState([P(0, 0, 100, 300), P(0, 90, 100, 240)], [{ rect: { x: 0, y: -20, w: 100, h: 20 }, owners: [0, 1] }]);
  const boxes = e.blurBoxes(s);
  assert.deepEqual(boxes.map((b) => b.ids), [[1, 3], [2]], '安全網は id の小さい持ち主の四角に入る');
  const t = e.removeBox(s, 1);
  assert.ok(t.regions.some((r) => r.id === 3), 'もう 1 人の持ち主がぼけているのに安全網が消えた');
  assert.deepEqual(e.blurBoxes(t).map((b) => b.ids), [[2, 3]]);
  const u = e.removeBox(t, 2);
  assert.ok(!u.regions.some((r) => r.id === 3), '持ち主が誰もぼけていないのに安全網が残った');
});

test('選び直し: 大きい四角を選んでいて、同じ所の近くで指の下に別の小さい四角が入ったら、いちばん小さい四角（fix round 1 M-3）', () => {
  const boxes = [
    { id: 1, rect: { x: 0, y: 0, w: 300, h: 300 } },
    { id: 4, rect: { x: 40, y: 40, w: 100, h: 100 } },
    { id: 9, rect: { x: 135, y: 135, w: 20, h: 20 } },
  ];
  const prevUnder = e.boxesUnder(boxes, 130, 130);
  assert.deepEqual(prevUnder, [4, 1]);
  assert.equal(e.pickBox(boxes, 138, 138, { currentId: 4, again: true, prevUnder }), 9, '新しく指の下に入った小さい四角を飛ばした');
  // 指の下の並びが同じなら巡回
  assert.equal(e.pickBox(boxes, 128, 128, { currentId: 4, again: true, prevUnder }), 1);
});

// 人の四角の無い顔を隠す範囲（顔の守りの地図の orphans）: 四角として選べて、× で消せる
const W = 1000, H = 1000;
const orphanScene = () => {
  const s = e.createState([P(600, 0, 100, 300)]);
  const faces = [{ rect: { x: 100, y: 100, w: 20, h: 24 }, cls: 'other', score: 0.9 }];
  return { s, faces };
};

test('人の四角の無い顔を隠す範囲は、ぼかしの四角（kind face）として選べ、× でその顔だけ隠さなくなる。取り消し 1 回で戻る（fix round 1 I-1）', () => {
  const { s, faces } = orphanScene();
  const plan = facePlan(s, faces, W, H);
  assert.equal(plan.orphans.length, 1);
  const boxes = e.blurBoxes(s, plan);
  const fb = boxes.find((b) => b.kind === 'face');
  assert.ok(fb, '顔を隠す範囲の四角が無い');
  assert.equal(fb.id, -1);
  assert.equal(e.pickBox(boxes, 110, 112), -1, '顔の上のタップで選べない');
  assert.ok(strengthAt(plan, 110, 112) >= 0.5, '前提: 顔がぼけていない');
  assert.equal(e.blurBoxes(s).some((b) => b.kind === 'face'), false, '地図が無ければ顔の四角は無い');
  // ×: その顔の × の印が 1 つ増え、地図からその顔を隠す範囲が無くなる（表示と保存は同じ地図）
  const t = e.removeBox(s, -1, plan);
  assert.equal(t.regions.filter((r) => r.kind === 'faceoff').length, 1);
  const plan2 = facePlan(t, faces, W, H);
  assert.equal(plan2.orphans.length, 0);
  assert.equal(strengthAt(plan2, 110, 112), 0, '× の後も顔がぼけている');
  assert.equal(e.hideRects(t).length, e.hideRects(s).length, '人のぼかしが変わった');
  assert.equal(e.blurBoxes(t, plan2).some((b) => b.kind === 'face'), false);
  // 取り消し 1 回で戻る
  const back = e.undo(t);
  assert.equal(back.regions, s.regions);
  assert.equal(facePlan(back, faces, W, H).orphans.length, 1);
});

test('人の四角の無い顔を隠す範囲を動かすと、× と同じ印を付けて、動かした所に囲んだ範囲を 1 つ足す（取り消し 1 回）', () => {
  const { s, faces } = orphanScene();
  const plan = facePlan(s, faces, W, H);
  const rect = { x: 90, y: 80, w: 60, h: 70 };
  const t = e.moveBox(s, -1, rect, plan);
  assert.equal(t.nextId, s.nextId + 2);
  const added = t.regions.find((r) => r.id === t.nextId - 1);
  assert.equal(added.kind, 'added');
  assert.deepEqual(added.rect, rect);
  assert.equal(t.regions.filter((r) => r.kind === 'faceoff').length, 1);
  const plan2 = facePlan(t, faces, W, H);
  assert.ok(strengthAt(plan2, 110, 112) >= 0.99, '動かした範囲の中の顔がぼけていない');
  assert.equal(e.undo(t).regions, s.regions);
});

// 顔の検出が無い写真の計画（くり抜きは行い、穴の顔は無い。Task 12c。下のテストにはぼかさない人がいない）
const plainPlan = (s) => facePlan(s, null, W, H);

test('消した後も重なったほかのぼかしがかかったままかの判定は、消した所の 2 割以上で見る（知らせを出すか。M-1・fix round 2 N-2）', () => {
  // A と B は顔の付近の半分以上が重なる別の人。C は離れた人
  const s = e.createState([P(0, 0, 100, 300), P(50, 0, 100, 300), P(600, 0, 100, 300)]);
  const faceOf = (t, id) => faceRect(t.regions.find((r) => r.id === id).rect);
  const a = e.removeBox(s, 1);
  assert.equal(stillBlurred(plainPlan(a), [faceOf(s, 1)]), true, 'B が重なっているのにぼけたままと判定しない');
  const c = e.removeBox(s, 3);
  assert.equal(stillBlurred(plainPlan(c), [faceOf(s, 3)]), false, '何も重なっていないのにぼけたままと判定した');
  // 消したモザイクの形（かけらの並び）は面積の重みで数える: 小さいかけらだけが覆われていても知らせない
  assert.equal(stillBlurred(plainPlan(a), [{ x: 60, y: 0, w: 30, h: 30 }, { x: 300, y: 0, w: 200, h: 200 }]), false);
  assert.equal(stillBlurred(plainPlan(a), [{ x: 60, y: 0, w: 30, h: 30 }]), true);
});

test('網の向こうの人の四角が、消した子の顔の付近の左上の角に少しかかるだけ（2 割未満）なら知らせない（実写真で見つけた場面。N-2）', () => {
  const s = e.createState([P(0, 100, 100, 300), P(-60, 0, 90, 180)]);
  const kid = faceRect(s.regions[0].rect);
  const t = e.removeBox(s, 1);
  assert.equal(e.blurBoxes(t).length, 1, '前提: 網の向こうの人はぼけたまま');
  assert.ok(strengthAt(plainPlan(t), kid.x + kid.w / 2, kid.y + kid.h / 2) < 0.5, '前提: 子の顔の中心は見える');
  assert.equal(stillBlurred(plainPlan(t), [kid]), false);
  assert.ok(strengthAt(plainPlan(t), 5, 105) >= 0.5);
});

// 1 つの人の検出の四角に 2 人の頭が入っている場面: 0 番の顔はその人、1 番の顔は隣の人
const twoHeads = () => ({
  s: e.createState([P(0, 0, 100, 300), P(600, 0, 100, 300)]),
  faces: [{ rect: { x: 40, y: 10, w: 20, h: 24 }, cls: 'other', score: 0.9 }, { rect: { x: 5, y: 70, w: 16, h: 18 }, cls: 'other', score: 0.9 }],
});
const centerOfFace = (f) => [f.rect.x + f.rect.w / 2, f.rect.y + f.rect.h / 2];

// 消す・動かす前と後で、新しく見えるようになった画素のうち、消したモザイクがぼかしていた所（footprint）の外のもの
function revealedOutside(plan0, plan1, footprintRects) {
  const a = strengthMap(plan0), b = strengthMap(plan1);
  const f = hideAlphaMap(W, H, footprintRects);
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] >= VISIBLE_MAX && b[i] < VISIBLE_MAX && f[i] <= 0) n++;
  return n;
}

test('×: 消したモザイクの範囲だけが見える。2 人の頭が入った四角を消すと両方の顔が見え（本人の顔を選ぶ仕組みはない）、取り消し 1 回で戻る（Task 12）', () => {
  const { s, faces } = twoHeads();
  const plan0 = facePlan(s, faces, W, H);
  assert.ok(faces.every((f) => strengthAt(plan0, ...centerOfFace(f)) >= 0.5), '前提: 2 人ともぼけている');
  const t = e.removeBox(s, 1, plan0);
  const plan = facePlan(t, faces, W, H);
  assert.ok(faces.every((f) => strengthAt(plan, ...centerOfFace(f)) < 0.5), '消したモザイクの中の顔が見えない');
  assert.equal(e.blurBoxes(t, plan).some((b) => b.kind === 'face'), false, '消した所に顔の四角を残した');
  assert.equal(t.regions.some((r) => r.cleared), false);
  assert.equal(revealedOutside(plan0, plan, plan0.hide.filter((r) => r.of === 1)), 0);
  assert.equal(e.undo(t).regions, s.regions);
});

test('×: 消した人（removed）は、ほかの自動のモザイクをくり抜かない（消したモザイクの外は見えるようにならない。Task 12）', () => {
  // 2 人の重なったぼかす人。どちらかを消しても、もう 1 人の四角は全部ぼけたまま
  const s = e.createState([P(0, 0, 100, 300), P(60, 20, 100, 300)]);
  const faces = [{ rect: { x: 100, y: 30, w: 20, h: 24 }, cls: 'other', score: 0.9 }];
  const plan0 = facePlan(s, faces, W, H);
  const t = e.removeBox(s, 1, plan0);
  const plan = facePlan(t, faces, W, H);
  assert.equal(plan.cutters.length, 0, '消した人がくり抜く人になった');
  const other = t.regions.find((r) => r.id === 2).rect;
  for (let y = other.y; y < other.y + other.h; y += 7) for (let x = other.x; x < other.x + other.w; x += 7) {
    assert.equal(strengthAt(plan, x, y), 1, `残った人の四角の中 (${x},${y})`);
  }
  assert.equal(revealedOutside(plan0, plan, plan0.hide.filter((r) => r.of === 1)), 0);
});

test('2 人の頭が入った自動の四角を、その人自身の顔の所だけに小さくすると、隣の人の顔は見える（動かした外枠の中だけがぼける。Task 12）', () => {
  const { s, faces } = twoHeads();
  const plan0 = facePlan(s, faces, W, H);
  const t = e.moveBox(s, 1, { x: 35, y: 5, w: 30, h: 35 }, plan0);
  const plan = facePlan(t, faces, W, H);
  assert.ok(strengthAt(plan, ...centerOfFace(faces[0])) >= 0.99, '動かした範囲の中の顔がぼけていない');
  assert.ok(strengthAt(plan, ...centerOfFace(faces[1])) < 0.5);
  assert.equal(revealedOutside(plan0, plan, plan0.hide.filter((r) => r.of === 1)), 0, '元のモザイクの外が見えた');
});

test('ぼかさない人自身の顔（自チームの子など）は、消した人の枠の中にあっても隠し直さない', () => {
  // 後ろの人（ぼかす）の枠の中に、手前のぼかさない子の顔がある。後ろの人を消すと、子の顔は見える
  const s = e.createState([P(0, 0, 200, 400), P(20, 60, 60, 200, 'keep')]);
  const faces = [{ rect: { x: 90, y: 10, w: 20, h: 24 }, cls: 'other', score: 0.9 }, { rect: { x: 40, y: 65, w: 20, h: 24 }, cls: 'other', score: 0.9 }];
  const t = e.removeBox(s, 1, facePlan(s, faces, W, H));
  const plan = facePlan(t, faces, W, H);
  assert.ok(strengthAt(plan, ...centerOfFace(faces[1])) < 0.5, 'ぼかさない子の顔を隠し直した');
  assert.equal(e.blurBoxes(t, plan).some((b) => b.kind === 'face'), false);
});

test('顔を隠す範囲を消した後の知らせは、その顔の中心がまだぼけているときだけ（fix round 3）', () => {
  const plan = plainPlan(e.createState([P(100, 100, 50, 50)]));
  assert.equal(faceCenterBlurred(plan, { x: 110, y: 110, w: 20, h: 20 }), true);
  assert.equal(faceCenterBlurred(plan, { x: 140, y: 90, w: 30, h: 30 }), false, '中心がぼかしの外なら知らせない（端がかかっていても）');
});

test('顔を隠す範囲を消したとき、顔の中心が見えて端の角だけに隣のぼかしがかかるなら知らせない（N-2）', () => {
  const faces = [{ rect: { x: 100, y: 100, w: 100, h: 100 }, cls: 'other', score: 0.9 }];
  const s = e.createState([P(185, 185, 100, 300), P(600, 0, 100, 300)]);
  const plan = facePlan(s, faces, W, H);
  const fb = e.blurBoxes(s, plan).find((b) => b.kind === 'face');
  assert.ok(fb, '前提: 顔を隠す範囲がある');
  const t = e.removeBox(s, fb.id, plan);
  const plan2 = facePlan(t, faces, W, H);
  assert.ok(strengthAt(plan2, 150, 150) < 0.5, '前提: 顔の中心は見える');
  assert.ok(strengthAt(plan2, 190, 190) >= 0.5, '前提: 顔の右下の角は隣のぼかしの中');
  assert.equal(stillBlurred(plan2, [faces[0].rect]), false);
});

// ---- くり抜いたモザイクの四角（Task 12） ----
// 後ろの人（ぼかす。id 1）・その前のぼかさない子（id 2）
const cutScene = () => e.createState([P(100, 100, 300, 500), P(180, 250, 120, 300, 'keep')]);

test('くり抜いたモザイク: 四角は 1 つ（外枠は元の四角）で、shape はかけら。子の上のタップでは選ばれず、かけらの上で選ばれる', () => {
  const s = cutScene();
  const plan = facePlan(s, [], W, H);
  const boxes = e.blurBoxes(s, plan);
  assert.equal(boxes.length, 1);
  assert.deepEqual(boxes[0].rect, { x: 100, y: 100, w: 300, h: 500 });
  assert.ok(boxes[0].shape.length >= 2, `かけら ${boxes[0].shape.length}`);
  assert.equal(e.pickBox(boxes, 240, 400), null, '子の体の上のタップでくり抜いたモザイクを選んだ');
  assert.equal(e.pickBox(boxes, 120, 400), 1);
  assert.deepEqual(e.focusOrder(boxes), [1]);
  // 消すとかけらすべてがなくなる
  const t = e.removeBox(s, 1, plan);
  assert.equal(e.blurBoxes(t, facePlan(t, [], W, H)).length, 0);
});

test('くり抜いたモザイクを子より大きく広げると「回」の形になり、子の外の 4 方向はぼける（外枠を変えたらくり抜きを作り直す）', () => {
  const s = cutScene();
  // 子の四角を囲む自動のモザイクを作り（動かす）、子より大きく広げる
  const kidFace = [{ rect: { x: 220, y: 255, w: 40, h: 46 }, cls: 'own', score: 0.9 }];   // 子の顔（頭の高さもくり抜く）
  const ring = { x: 100, y: 150, w: 280, h: 500 };
  const s1 = e.moveBox(s, 1, ring, facePlan(s, kidFace, W, H));
  const id = s1.nextId - 1;
  const plan = facePlan(s1, kidFace, W, H);
  const box = e.blurBoxes(s1, plan).find((b) => b.id === id);
  assert.deepEqual(box.rect, ring);
  const at = (x, y) => strengthAt(plan, x, y);
  assert.equal(at(160, 400), 1, '左');
  assert.equal(at(340, 400), 1, '右');
  assert.equal(at(240, 200), 1, '上');
  assert.equal(at(240, 640), 1, '下（伸ばした足の先より下）');
  assert.equal(at(240, 400), 0, '子の体');
  assert.equal(at(240, 260), 0, '子の頭');
  assert.equal(at(190, 260), 1, '子の頭の横（後ろの人の顔が出やすい所）');
});

test('利用者がぼかすにした人（hide かつ touched）のモザイクを動かす・広げると、くり抜かない範囲（added）になる（Task 12c I-1）', () => {
  // 後ろの人を利用者がぼかすにした（写真 NG の子をわざとぼかした場面）
  const s = cutScene();
  const s0 = { ...s, regions: s.regions.map((r) => (r.id === 1 ? { ...r, touched: true } : r)) };
  const plan0 = facePlan(s0, [], W, H);
  assert.equal(strengthAt(plan0, 240, 400), 1, '前提: 動かす前はくり抜かない');
  const ring = { x: 90, y: 90, w: 330, h: 540 };
  const box = e.blurBoxes(s0, plan0)[0];
  assert.equal(e.moveKind(s0, box, ring, plan0), 'added', '動かしている間の形と離した後が食い違う');
  const s1 = e.moveBox(s0, 1, ring, plan0);
  const added = s1.regions.find((r) => r.id === s1.nextId - 1);
  assert.equal(added.kind, 'added');
  const plan1 = facePlan(s1, [], W, H);
  assert.equal(strengthAt(plan1, 240, 400), 1, '広げたら子の上の体が見えた');
  assert.equal(strengthAt(plan1, 95, 95), 1);
  // 自動でぼかしているだけの人は今までどおり 'moved'（くり抜き直す）
  const plainBox = e.blurBoxes(s, facePlan(s, [], W, H))[0];
  assert.equal(e.moveKind(s, plainBox, ring, facePlan(s, [], W, H)), 'moved');
  assert.equal(e.undo(s1).regions, s0.regions);
});

test('自動のモザイクを子の形の中へ動かし、くり抜くとかけらが残らないときは、くり抜かない範囲（added）になる。選べて消せる（Task 12c I-2）', () => {
  const s = cutScene();
  const plan0 = facePlan(s, [], W, H);
  const box = e.blurBoxes(s, plan0)[0];
  const inside = { x: 190, y: 400, w: 100, h: 150 };   // 子の体の形の中
  assert.equal(e.moveKind(s, box, inside, plan0), 'added');
  const s1 = e.moveBox(s, 1, inside, plan0);
  const id = s1.nextId - 1;
  assert.equal(s1.regions.find((r) => r.id === id).kind, 'added');
  assert.equal(s1.regions.some((r) => r.kind === 'moved'), false, '選べない moved が残った');
  const plan1 = facePlan(s1, [], W, H);
  const boxes = e.blurBoxes(s1, plan1);
  assert.deepEqual(boxes.find((b) => b.id === id)?.shape, [inside]);
  assert.equal(strengthAt(plan1, 240, 475), 1, '置いた所がぼけない');
  assert.equal(e.pickBox(boxes, 240, 475), id);
  assert.equal(e.removeBox(s1, id, plan1).regions.some((r) => r.id === id), false);
  // 一部だけ子にかかる所へ動かすと 'moved'（くり抜き直す）。そこから子の形の中へ動かすと、同じ id のまま added になる
  const part = { x: 250, y: 400, w: 120, h: 150 };
  const s2 = e.moveBox(s, 1, part, plan0);
  const mid = s2.nextId - 1;
  assert.equal(s2.regions.find((r) => r.id === mid).kind, 'moved');
  const plan2 = facePlan(s2, [], W, H);
  assert.equal(e.moveKind(s2, e.blurBoxes(s2, plan2).find((b) => b.id === mid), inside, plan2), 'added');
  const s3 = e.moveBox(s2, mid, inside, plan2);
  assert.equal(s3.nextId, s2.nextId);
  assert.equal(s3.regions.find((r) => r.id === mid).kind, 'added');
  assert.equal(e.undo(s3).regions, s2.regions);
  // 動かした後にくり抜く人が増えて形が無くなる 'moved' も、計画ではくり抜かない（選べないモザイクを残さない）
  const late = { ...s2, regions: s2.regions.map((r) => (r.id === mid ? { ...r, rect: inside } : r)) };
  const planL = facePlan(late, [], W, H);
  assert.equal(strengthAt(planL, 240, 475), 1);
  assert.ok(e.blurBoxes(late, planL).some((b) => b.id === mid));
});
