import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../js/editor.js';

const P = (x, y, w, h, decision, extra = {}) => ({ rect: { x, y, w, h }, decision, small: false, teamScore: null, torsoSig: [1, 0], bodySig: [1, 0], ...extra });

test('検出ゼロでも状態を作れ、追加だけで隠す範囲を作れる', () => {
  let s = e.createState([]);
  assert.deepEqual(e.hideRects(s), []);
  s = e.addHide(s, { x: 10, y: 10, w: 50, h: 50 });
  assert.equal(e.hideRects(s).length, 1);
  // 囲んでぼかした範囲は人と別の強さの式（blur.js の areaSigmaFor）を使う印を付ける。人の四角には付けない
  assert.equal(e.hideRects(s)[0].area, true);
  const p = e.createState([P(0, 0, 100, 200, 'hide')]);
  assert.equal(e.hideRects(p)[0].area, undefined);
});
test('除外範囲（消しゴム）・全員ぼかすは無い。ぼかさない範囲は隠す範囲に入れず、タップの切り替えで選ばない（Task 6c・8b）', () => {
  assert.equal(e.addExclude, undefined);
  assert.equal(e.hideAll, undefined);
  assert.equal(e.excludeRects, undefined);
  let s = e.createState([P(0, 0, 50, 100, 'hide')]);
  s = e.keepInRect(s, { x: 0, y: 0, w: 30, h: 30 });
  const keepId = s.regions.at(-1).id;
  s = e.addHide(s, { x: 0, y: 0, w: 100, h: 100 });
  assert.deepEqual(e.keepRects(s), [{ x: 0, y: 0, w: 30, h: 30 }]);
  assert.equal(e.hideRects(s).length, 2);   // ぼかさない範囲は隠す範囲に入れない
  assert.equal(e.toggleRegion(s, keepId), s);
});
test('利用者の［ぼかす］の印（user）: 囲んでぼかした範囲・利用者がぼかした人とその安全網だけ。自動でぼかしている人・持ち主の無い安全網には付けない', () => {
  let s = e.createState(
    [P(0, 0, 50, 100, 'hide'), P(100, 0, 50, 100, 'keep')],
    [{ rect: { x: 0, y: 0, w: 10, h: 10 }, blurH: 50, owners: [1] }, { rect: { x: 300, y: 0, w: 10, h: 10 }, blurH: 50, owners: [] }],
  );
  const users = (st) => e.hideRects(st).map((r) => [r.x, !!r.user]);
  assert.deepEqual(users(s), [[0, false], [300, false]]);   // 自動でぼかしている人と持ち主の無い安全網
  s = e.toggleRegion(s, 2);                                  // 利用者が 2 人目をぼかす → その人と持ち主に従う安全網
  assert.deepEqual(users(s), [[0, false], [100, true], [0, true], [300, false]]);
  s = e.addHide(s, { x: 400, y: 0, w: 20, h: 20 });
  assert.deepEqual(e.hideRects(s).at(-1), { x: 400, y: 0, w: 20, h: 20, area: true, user: true });
  // 利用者が一度ぼかさないにしてからぼかしに戻した人も、利用者のぼかす
  s = e.toggleRegion(e.toggleRegion(s, 1), 1);
  assert.equal(e.hideRects(s)[0].user, true);
});
test('囲んだ範囲を動かす・大きさを変える: 取り消し 1 回で戻る。id と並びは変わらない', () => {
  let s = e.createState([P(10, 10, 20, 40, 'hide'), P(200, 10, 20, 40, 'hide')]);
  s = e.addHide(s, { x: 0, y: 0, w: 60, h: 60 });
  const id = s.regions.at(-1).id;
  // 移動・大きさ（setAreaRect）
  const moved = e.setAreaRect(s, id, { x: 5, y: 6, w: 60, h: 60 });
  assert.deepEqual(moved.regions.at(-1).rect, { x: 5, y: 6, w: 60, h: 60 });
  assert.equal(moved.regions.at(-1).id, id);
  assert.deepEqual(e.undo(moved).regions, s.regions);
  assert.equal(e.setAreaRect(s, id, { x: 0, y: 0, w: 60, h: 60 }), s, '同じなら何もしない');
  assert.equal(e.setAreaRect(s, id, { x: 0, y: 0, w: 2, h: 60 }), s, '小さすぎる形にはしない');
  assert.equal(e.setAreaRect(s, 1, { x: 0, y: 0, w: 60, h: 60 }), s, '人は動かさない');
});
test('小さすぎるドラッグは無視', () => {
  const s = e.createState([]);
  assert.equal(e.addHide(s, { x: 0, y: 0, w: 3, h: 50 }), s);
});
test('reclassify は利用者が触った人を上書きしない', () => {
  let s = e.createState([P(0, 0, 50, 100, 'hide'), P(100, 0, 50, 100, 'hide')]);
  s = e.toggleRegion(s, 1);                        // 1人目を手で keep に
  s = e.toggleRegion(s, 1);                        // さらに手で hide に戻す
  s = e.reclassify(s, () => 'keep');
  assert.deepEqual(s.regions.map(r => r.hide), [true, false]);
});
test('applyRemembered: 当てはまる未操作の人だけぼかさないにする。小さい人と操作済みの人は変えない', () => {
  let s = e.createState([
    P(0, 0, 50, 100, 'hide', { bodySig: [1, 0] }),
    P(100, 0, 50, 100, 'hide', { bodySig: [0, 1] }),
    P(200, 0, 10, 20, 'hide', { bodySig: [1, 0], small: true }),
    P(300, 0, 50, 100, 'hide', { bodySig: [1, 0] }),
  ]);
  s = e.toggleRegion(e.toggleRegion(s, 4), 4);   // id 4 の人は利用者が触った（ぼかすのまま）
  const past = s.past.length;
  s = e.applyRemembered(s, (r) => r.bodySig[0] > 0.5);
  assert.deepEqual(s.regions.map(r => r.hide), [false, true, true, true]);
  assert.equal(s.past.length, past);
});
test('applyRemembered で誰も変わらなければ同じ状態を返す', () => {
  const s = e.createState([P(0, 0, 50, 100, 'hide')]);
  assert.equal(e.applyRemembered(s, () => false), s);
});
test('keepInRect は中心が範囲内の人（小さい人も）をまとめて残し、囲んだ場所をぼかさない範囲にする。取り消しで1回で戻る', () => {
  let s = e.createState([
    P(10, 10, 10, 20, 'hide', { small: true }),
    P(40, 10, 10, 20, 'hide', { small: true }),
    P(300, 300, 50, 100, 'hide'),
  ]);
  s = e.keepInRect(s, { x: 0, y: 0, w: 100, h: 50 });
  assert.deepEqual(s.regions.map(r => [r.kind, r.hide]), [['person', false], ['person', false], ['person', true], ['keep', false]]);
  assert.deepEqual(e.keepRects(s), [{ x: 0, y: 0, w: 100, h: 50 }]);
  s = e.undo(s);
  assert.deepEqual(s.regions.map(r => r.hide), [true, true, true]);
  // 人のいない所を囲んでも、ぼかさない範囲はできる（重なった自動のぼかしを外すため。Task 8b）。小さすぎる囲みは何もしない
  assert.equal(e.keepRects(e.keepInRect(s, { x: 500, y: 500, w: 10, h: 10 })).length, 1);
  assert.equal(e.keepInRect(s, { x: 500, y: 500, w: 2, h: 10 }), s);
});
test('keepInRect は囲みの中に完全に入っている「ぼかす」の四角も消し、はみ出す四角は残す。取り消し 1 回で全部戻る（Task 6c）', () => {
  let s = e.createState([P(10, 10, 20, 40, 'hide')]);
  s = e.addHide(s, { x: 5, y: 5, w: 40, h: 40 });      // 囲みの中
  s = e.addHide(s, { x: 80, y: 0, w: 40, h: 40 });     // 囲みからはみ出す
  s = e.addHide(s, { x: 300, y: 300, w: 20, h: 20 });  // 囲みの外
  const before = s;
  s = e.keepInRect(s, { x: 0, y: 0, w: 100, h: 60 });
  assert.deepEqual(s.regions.map((r) => [r.kind, r.hide]), [['person', false], ['added', true], ['added', true], ['keep', false]]);
  assert.deepEqual(s.regions.slice(1, 3).map((r) => r.rect.x), [80, 300]);
  assert.deepEqual(e.undo(s).regions, before.regions);
  // 人がいなくても、中に四角があれば消す
  const only = e.addHide(e.createState([]), { x: 10, y: 10, w: 10, h: 10 });
  assert.deepEqual(e.keepInRect(only, { x: 0, y: 0, w: 50, h: 50 }).regions.map((r) => r.kind), ['keep']);
});
const keptIds = (s) => e.keptPersons(s).map((r) => r.id);
test('distinctKept: 別のぼかさない人の枠にほぼ収まり顔も重なる枠（同じ人）は数えない。顔の位置が違う人は数える', () => {
  const s = e.createState([
    P(0, 0, 100, 300, 'keep'),
    P(5, 5, 90, 280, 'keep'),       // 同じ人の 2 つ目の枠
    P(10, 150, 60, 140, 'keep'),    // 大きい枠の中だが顔の位置が違う人
    P(400, 0, 100, 300, 'hide'),
  ]);
  assert.equal(e.keptPersons(s).length, 3);
  assert.deepEqual(e.distinctKept(s).map((r) => r.id), [1, 3]);
});
test('同じ人の重なった枠は、ぼかすときだけ一緒に切り替える（外側だけぼかして内側の顔が見えたままにならない）。別の人は巻き込まない', () => {
  let s = e.createState([
    P(0, 0, 100, 300, 'keep'),
    P(5, 5, 90, 280, 'keep'),       // 同じ人の 2 つ目の枠
    P(10, 150, 60, 140, 'keep'),    // 大きい枠の中だが顔の位置が違う人
  ]);
  assert.deepEqual(e.samePersonIds(s, s.regions[0]), [2]);
  s = e.toggleRegion(s, 1);
  assert.deepEqual(s.regions.map((r) => r.hide), [true, true, false]);
  assert.equal(e.undo(s).regions[1].hide, false);   // 1 回の取り消しで一緒に戻る
  s = e.toggleRegion(s, 2);         // ぼかさないにするのは、タップした枠だけ（fix round 3）
  assert.deepEqual(s.regions.map((r) => r.hide), [true, false, false]);
  s = e.toggleRegion(s, 1);
  assert.deepEqual(s.regions.map((r) => r.hide), [false, false, false]);
  s = e.toggleRegion(s, 2);         // 内側をぼかしても外側と一緒にぼける
  assert.deepEqual(s.regions.map((r) => r.hide), [true, true, false]);
});

test('サンプル写真の実数: 子と相手が 1 つの枠（#10）と相手だけの枠（#30）。ぼかさないは枠ごとで、相手の顔は見えないまま', () => {
  const OPP = [955, 418];   // 相手の顔
  const covered = (s) => s.regions.some((r) => r.hide && r.rect.x <= OPP[0] && OPP[0] <= r.rect.x + r.rect.w &&
    r.rect.y <= OPP[1] && OPP[1] <= r.rect.y + r.rect.h);
  const s0 = e.createState([P(928, 415, 100, 267, 'hide'), P(924, 405, 68, 169, 'hide')]);
  // この 2 つは「同じ人」とみなされる形（ぼかすときは一緒）
  assert.deepEqual(e.samePersonIds(s0, s0.regions[0]), [2]);
  // #10 だけぼかさない。#30 はぼかしたままで、相手の顔はぼける（ぼかすが優先）
  const a = e.toggleRegion(s0, 1);
  assert.deepEqual(a.regions.map((r) => r.hide), [false, true]);
  assert.ok(covered(a));
  // #30 だけぼかさない。#10 がぼかしたまま
  const b = e.toggleRegion(s0, 2);
  assert.deepEqual(b.regions.map((r) => r.hide), [true, false]);
  assert.ok(covered(b));
  // 両方をぼかさないにしたときは、保存前の確認に両方の顔を並べる（相手の顔が #10 のアップに収まらないため）
  const both = e.toggleRegion(a, 2);
  assert.ok(!covered(both));
  assert.deepEqual(e.distinctKept(both).map((r) => r.id), [1, 2]);
  assert.equal(e.keptPeopleCount(both), 1);   // 人数は同じ人の重なった枠を 1 人と数える（round 2 と同じ数え方）
  // どちらかをぼかせば、両方ぼける
  assert.deepEqual(e.toggleRegion(both, 1).regions.map((r) => r.hide), [true, true]);
  assert.deepEqual(e.toggleRegion(both, 2).regions.map((r) => r.hide), [true, true]);
});
test('keptPersons は残す人だけ', () => {
  const s = e.createState([P(0, 0, 50, 100, 'keep'), P(100, 0, 50, 100, 'hide')]);
  assert.equal(e.keptPersons(s).length, 1);
});
test('ぼかすだけの安全網: 常にぼかし、タップ・囲んでぼかさない・判定のやり直し・記憶でも変わらず、人数に入らない（Task 6d）', () => {
  const guard = { rect: { x: 300, y: 10, w: 40, h: 20 }, blurH: 200 };
  let s = e.createState([P(0, 0, 50, 100, 'keep'), P(100, 0, 50, 100, 'hide')], [guard]);
  // 人の id は並び順 + 1 のまま、安全網はその後ろ
  assert.deepEqual(s.regions.map((r) => [r.id, r.kind, r.hide]), [[1, 'person', false], [2, 'person', true], [3, 'guard', true]]);
  assert.equal(s.nextId, 4);
  // ぼかす範囲に入り、ぼかしの強さは元の検出の高さ
  assert.deepEqual(e.hideRects(s).at(-1), { x: 300, y: 10, w: 40, h: 20, blurH: 200 });
  assert.equal(e.hideRects(s)[0].blurH, undefined);
  // id で切り替えても変わらない
  assert.equal(e.toggleRegion(s, 3), s);
  // 囲んでぼかさない: 人だけがぼかさないになり、安全網はぼかしたまま
  const kept = e.keepInRect(s, { x: -10, y: -10, w: 400, h: 200 });
  assert.deepEqual(kept.regions.map((r) => r.hide), [false, false, true, false]);
  assert.equal(kept.regions[2].kind, 'guard');
  // 判定のやり直し・服装の記憶でも変わらない
  assert.equal(e.reclassify(s, () => 'keep').regions[2].hide, true);
  assert.equal(e.applyRemembered(s, () => true).regions[2].hide, true);
  // 人数は人だけ
  assert.equal(e.keptPeopleCount(kept), 2);
  assert.deepEqual(e.keptPersons(kept).map((r) => r.id), [1, 2]);
});
test('持ち主のいる安全網は、持ち主のぼかす／ぼかさないに従う。持ち主が複数ならどれかがぼかすならぼかす（修正ラウンド 1）', () => {
  const s = e.createState(
    [P(0, 0, 50, 100, 'keep'), P(100, 0, 50, 100, 'hide')],
    [{ rect: { x: 50, y: 0, w: 10, h: 20 }, blurH: 100, owners: [0] },
      { rect: { x: 60, y: 0, w: 10, h: 20 }, blurH: 100, owners: [0, 1] },
      { rect: { x: 300, y: 0, w: 10, h: 20 }, blurH: 100, owners: [] }],
  );
  assert.deepEqual(s.regions.filter((r) => r.kind === 'guard').map((r) => r.ownerIds), [[1], [1, 2], []]);
  const shown = (st) => e.hideRects(st).map((r) => r.x);
  assert.deepEqual(shown(s), [100, 60, 300]);   // 持ち主 1 はぼかさない → 1 番目の安全網はぼかさない
  const both = e.toggleRegion(s, 1);              // 持ち主 1 をぼかす → 従う
  assert.deepEqual(shown(both), [0, 100, 50, 60, 300]);
  const none = e.keepInRect(s, { x: -10, y: -10, w: 200, h: 200 });   // 2 人ともぼかさない
  assert.deepEqual(shown(none), [300]);
});
test('履歴は50件まで', () => {
  let s = e.createState([]);
  for (let i = 0; i < 60; i++) s = e.addHide(s, { x: i, y: 0, w: 10, h: 10 });
  assert.equal(s.past.length, 50);
});
