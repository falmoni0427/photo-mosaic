import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../js/geometry.js';

// ---- 四角の和の形（Task 12） ----
const areaSum = (rs) => rs.reduce((a, r) => a + r.w * r.h, 0);
test('unionCells: 重なった四角の和を、互いに重ならない四角に分ける（面積は和と同じ）', () => {
  const cells = g.unionCells([{ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }]);
  assert.equal(areaSum(cells), 175);
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) assert.ok(!g.rectsOverlap(cells[i], cells[j]), '重なっている');
});
test('unionOutline: 「回」の形は外側の 4 辺と内側の 4 辺。凹みの形は 8 本', () => {
  const ring = [{ x: 0, y: 0, w: 30, h: 10 }, { x: 0, y: 20, w: 30, h: 10 }, { x: 0, y: 0, w: 10, h: 30 }, { x: 20, y: 0, w: 10, h: 30 }];
  const segs = g.unionOutline(ring);
  const len = segs.reduce((a, s) => a + Math.hypot(s.x1 - s.x0, s.y1 - s.y0), 0);
  assert.equal(len, 120 + 40, '外周 120・内周 40');
  assert.equal(segs.length, 8);
  // 上が凹んだ形（凹の字）
  const notch = g.unionOutline([{ x: 0, y: 0, w: 10, h: 30 }, { x: 20, y: 0, w: 10, h: 30 }, { x: 0, y: 20, w: 30, h: 10 }]);
  assert.equal(notch.length, 8);
});
test('freeRects: 除いた残りの極大の四角（重なってよい）と、残りの格子', () => {
  const f = g.freeRects({ x: 0, y: 0, w: 30, h: 30 }, [{ x: 10, y: 10, w: 10, h: 30 }]);
  const rects = f.maximal.map((m) => m.rect);
  assert.deepEqual(rects.map((r) => [r.x, r.y, r.w, r.h]).sort(), [[0, 0, 10, 30], [0, 0, 30, 10], [20, 0, 10, 30]].sort());
  assert.equal(areaSum(f.cellsOf(f.free)), 900 - 200);
});

test('faceSquare: 顔付近を中心にした正方形。写真の端では写真の中に収める', () => {
  // 顔付近 = x 938〜1018、y 415〜508.45（サンプル写真の枠の実数）→ 一辺 93.45 の正方形
  const s = g.faceSquare({ x: 928, y: 415, w: 100, h: 267 });
  assert.ok(Math.abs(s.w - 93.45) < 1e-9 && s.w === s.h);
  assert.ok(Math.abs(s.x + s.w / 2 - 978) < 1e-9 && Math.abs(s.y - 415) < 1e-9);
  const edge = g.faceSquare({ x: 0, y: 0, w: 100, h: 300 }, 80, 1000);
  assert.deepEqual([edge.x, edge.y, edge.w], [0, 12.5, 80]);   // 一辺は写真の幅まで、中心の高さは顔付近の中心
});

test('fitWithin は長辺を縮め、拡大はしない', () => {
  assert.deepEqual(g.fitWithin(4032, 3024, 1600), { w: 1600, h: 1200, scale: 1600 / 4032 });
  assert.deepEqual(g.fitWithin(1000, 800, 1600), { w: 1000, h: 800, scale: 1 });
});
test('fitPixels は 48MP を上限以下にする', () => {
  const r = g.fitPixels(8064, 6048, 16_000_000);
  assert.ok(r.w * r.h <= 16_000_000);
  assert.ok(r.w * r.h > 15_000_000);
  assert.deepEqual(g.fitPixels(4032, 3024, 16_000_000), { w: 4032, h: 3024, scale: 1 });
});
test('makeTiles は 2x2 で重なり付きの4枚を返し、画像内に収まる', () => {
  const t = g.makeTiles(1600, 1200, 2, 2, 0.15);
  assert.equal(t.length, 4);
  for (const r of t) { assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1600 && r.y + r.h <= 1200); }
  assert.ok(t[0].w > 800 && t[0].h > 600);
});
test('mergeDetections は重複を除き、別人は残す', () => {
  const dets = [
    { rect: { x: 0, y: 0, w: 100, h: 200 }, score: 0.9 },
    { rect: { x: 5, y: 5, w: 100, h: 200 }, score: 0.5 },   // ほぼ同じ → 捨てる
    { rect: { x: 10, y: 10, w: 40, h: 80 }, score: 0.6 },   // 大きい枠にほぼ包含 → 捨てる
    { rect: { x: 300, y: 0, w: 100, h: 200 }, score: 0.4 }, // 別人 → 残す
  ];
  const m = g.mergeDetections(dets, { iouThreshold: 0.5, containThreshold: 0.85 });
  assert.equal(m.length, 2);
  assert.equal(m[0].score, 0.9);
});
test('人の枠の統合: 大きい枠に包含された別人の枠は残し、IoU が高い重複だけ消す', async () => {
  const { mergePeople, MERGE } = await import('../js/people.js');
  // 自チームの子と相手が 1 つになった枠（大）と、相手だけの枠（小。大きい枠に 95% 含まれ、IoU は 0.36）
  const both = { rect: { x: 928, y: 415, w: 100, h: 267 }, score: 0.74, tile: null };
  const opponent = { rect: { x: 924, y: 405, w: 68, h: 169 }, score: 0.34, tile: null };
  const dup = { rect: { x: 930, y: 418, w: 98, h: 262 }, score: 0.5, tile: null };   // 大きい枠とほぼ同じ
  assert.ok(g.containment(opponent.rect, both.rect) > 0.85);
  const m = mergePeople([both, opponent, dup], 1477, 1108);
  assert.deepEqual(m.map((d) => d.score), [0.74, 0.34]);
  assert.ok(MERGE.containThreshold > 1);
});
test('タイルの内側の辺で切れた切れ端は、続きを持つ大きい枠があれば捨てる', () => {
  const tile = { x: 0, y: 0, w: 500, h: 400 };
  const whole = { rect: { x: 300, y: 200, w: 100, h: 300 }, score: 0.6, tile: null };
  const piece = { rect: { x: 300, y: 200, w: 100, h: 200 }, score: 0.9, tile };   // 下の辺（y=400）で切れた上半身
  const near = { rect: { x: 100, y: 200, w: 60, h: 200 }, score: 0.8, tile };      // 辺に接するが続きの枠が無い
  const out = g.dropTileFragments([whole, piece, near], 1000, 800, { covered: 0.5, eps: 2 });
  assert.deepEqual(out, [whole, near]);
});
test('subtractRect は重なりを除いた残り（上・下・左・右）を返す', () => {
  const a = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepEqual(g.subtractRect(a, { x: 200, y: 0, w: 10, h: 10 }), [a]);          // 重ならない
  assert.deepEqual(g.subtractRect(a, { x: -10, y: -10, w: 200, h: 100 }), []);         // 覆われる
  assert.deepEqual(g.subtractRect(a, { x: 20, y: 30, w: 200, h: 100 }), [
    { x: 0, y: 0, w: 100, h: 30 },   // 上
    { x: 0, y: 30, w: 20, h: 20 },   // 左
  ]);
  const inner = g.subtractRect(a, { x: 10, y: 10, w: 20, h: 20 });
  assert.equal(inner.length, 4);
  assert.equal(inner.reduce((s, r) => s + g.area(r), 0), g.area(a) - 400);
});
test('ぼかすだけの安全網: 統合で消した検出の頭の付近のうち、どの人の枠にも入っていない所（サンプル写真の CPU の実数）', async () => {
  const { uncoveredHeads, GUARD } = await import('../js/people.js');
  // 残った枠: 左の人・右の人。消えた検出: 切れ端 2 つ・IoU の重複 1 つ。どれも 2 人の後ろの人の顔 (609,316) を含む
  const left = { rect: { x: 450, y: 329, w: 158, h: 208 }, score: 0.57, tile: null };
  const right = { rect: { x: 628, y: 185, w: 110, h: 240 }, score: 0.8, tile: null };
  const fragA = { rect: { x: 601, y: 314, w: 138, h: 175 }, score: 0.613, tile: { x: 313, y: 313, w: 481, h: 482 } };
  const fragB = { rect: { x: 461, y: 308, w: 152, h: 115 }, score: 0.613, tile: { x: 313, y: 0, w: 481, h: 425 } };
  const dup = { rect: { x: 483, y: 312, w: 144, h: 197 }, score: 0.344, tile: null };
  const guards = uncoveredHeads([left, right, fragA, fragB, dup], [left, right]);
  assert.ok(guards.some((q) => g.rectContains(q.rect, 609, 316)), '顔の点が安全網に入る');
  // 顔の高さでは、横 462〜627（右の人の枠の左端まで）を切れ目なく覆う（顔の右側も残さない）
  for (let x = 462; x <= 627; x++) assert.ok(guards.some((q) => g.rectContains(q.rect, x, 320)), `x=${x}`);
  for (const q of guards) {
    // 残った人の枠とは重ならない（その所はその人のぼかす／ぼかさないに従う）
    for (const k of [left, right]) assert.equal(g.iou(q.rect, k.rect), 0);
    assert.ok(q.rect.w >= GUARD.minSide && q.rect.h >= GUARD.minSide);
    assert.ok([fragA, fragB, dup].some((d) => d.rect.h === q.blurH), 'ぼかしの強さは元の検出の高さ');
  }
  // 持ち主: 頭が左の人の顔付近にある重複は左の人に従う。切れ端 2 つは持ち主なし（常にぼかす）で、
  // 顔の点はその 2 つだけでも覆われる（修正ラウンド 1）
  for (const q of guards) assert.deepEqual(q.owners, q.blurH === dup.rect.h ? [0] : []);
  assert.ok(guards.some((q) => !q.owners.length && g.rectContains(q.rect, 609, 316)));
  // 頭の付近が残った枠にすっかり入る重複は、安全網にしない
  const inside = { rect: { x: 455, y: 335, w: 140, h: 190 }, score: 0.3, tile: null };
  assert.deepEqual(uncoveredHeads([left, inside], [left]), []);
  // 細い切れ端（minSide 未満）は捨てる
  const thin = { rect: { x: 452, y: 329 - GUARD.minSide + 1, w: 150, h: 200 }, score: 0.3, tile: null };
  assert.deepEqual(uncoveredHeads([left, thin], [left]), []);
});
test('同じ人の重複から作った安全網は、その人を持ち主にする（サンプル写真の CPU の実数。修正ラウンド 1）', async () => {
  const { uncoveredHeads } = await import('../js/people.js');
  const other = { rect: { x: 100, y: 100, w: 80, h: 250 }, score: 0.9, tile: null };
  const kid = { rect: { x: 688, y: 385, w: 94, h: 288 }, score: 0.7, tile: null };
  const dup1 = { rect: { x: 630, y: 428, w: 147, h: 230 }, score: 0.5, tile: null };
  const dup2 = { rect: { x: 666, y: 420, w: 114, h: 247 }, score: 0.4, tile: null };
  const guards = uncoveredHeads([other, kid, dup1, dup2], [other, kid]);
  assert.ok(guards.length >= 2);
  // 子の顔 (690,470) のすぐ左の安全網は、子（merged の 1 番目）に従う
  for (const q of guards) assert.deepEqual(q.owners, [1]);
  assert.ok(guards.some((q) => q.rect.x + q.rect.w === 688));
});
test('持ち主にするのは、統合でその枠に消された重複（IoU が統合の基準以上）で頭も顔付近にあるときだけ（修正ラウンド 2）', async () => {
  const { uncoveredHeads, MERGE } = await import('../js/people.js');
  const kid = { rect: { x: 688, y: 385, w: 94, h: 288 }, score: 0.7, tile: null };
  // 反例: 枠の無い他人の頭の検出。頭の点 (745,385) は子の顔付近に入るが、大きさ・位置が違う（IoU 0.24）→ 持ち主なし。
  // 子の枠に入る割合は 38% で、R4c の「作らない」条件（55% 以上）には当たらない
  const stranger = { rect: { x: 620, y: 370, w: 250, h: 150 }, score: 0.3, tile: null };
  assert.ok(g.rectContains(g.faceRect(kid.rect), g.headPoint(stranger.rect).x, g.headPoint(stranger.rect).y));
  assert.ok(g.iou(stranger.rect, kid.rect) < MERGE.iouThreshold);
  const gs = uncoveredHeads([kid, stranger], [kid]);
  assert.ok(gs.length >= 1);
  for (const q of gs) assert.deepEqual(q.owners, []);
  // IoU が高くても、頭が顔付近に無い（ずれた）検出は持ち主なし
  const tall = { rect: { x: 688, y: 300, w: 94, h: 330 }, score: 0.3, tile: null };   // 頭 (735,333) は子の枠の上
  assert.ok(g.iou(tall.rect, kid.rect) >= MERGE.iouThreshold);
  for (const q of uncoveredHeads([kid, tall], [kid])) assert.deepEqual(q.owners, []);
  // 2 人の重複とみなせるときは両方を持ち主にする（editor.js の guardHidden で、どちらかがぼかすならぼかす）
  const k1 = { rect: { x: 100, y: 100, w: 80, h: 250 }, score: 0.9, tile: null };
  const k2 = { rect: { x: 104, y: 96, w: 80, h: 250 }, score: 0.8, tile: null };
  const both = { rect: { x: 102, y: 80, w: 80, h: 250 }, score: 0.4, tile: null };
  const g2 = uncoveredHeads([k1, k2, both], [k1, k2]);
  assert.ok(g2.length >= 1);
  for (const q of g2) assert.deepEqual(q.owners, [0, 1]);
});
test('持ち主の無い安全網は、頭が残った枠の中にあり 55% 以上その枠に入る検出からは作らない（R4c）', async () => {
  const { uncoveredHeads, MERGE, GUARD } = await import('../js/people.js');
  const K = { rect: { x: 100, y: 100, w: 100, h: 200 }, score: 0.9, tile: null };
  // 左へずらした複製。面積の 60% が K に入り、頭 (110,120) は K の中。IoU は統合の基準未満で持ち主なし
  const mk = (shift) => ({ rect: { x: 100 - shift, y: 100, w: 100, h: 200 }, score: 0.3, tile: null });
  const d60 = mk(40);
  assert.ok(g.containment(d60.rect, K.rect) >= GUARD.skipContain);
  assert.ok(g.iou(d60.rect, K.rect) < MERGE.iouThreshold);
  assert.ok(g.rectContains(K.rect, g.headPoint(d60.rect).x, g.headPoint(d60.rect).y));
  assert.deepEqual(uncoveredHeads([K, d60], [K]), []);
  // 50% しか入らない検出（頭 (100,120) は枠の左端）は従来どおり安全網を作る
  const d50 = mk(50);
  assert.equal(g.containment(d50.rect, K.rect), 0.5);
  assert.ok(g.rectContains(K.rect, g.headPoint(d50.rect).x, g.headPoint(d50.rect).y));
  const gs50 = uncoveredHeads([K, d50], [K]);
  assert.ok(gs50.length >= 1);
  for (const q of gs50) assert.deepEqual(q.owners, []);
  // 頭がどの枠にも入らない検出は、60% が枠に入っていても安全網を作る
  const dOut = { rect: { x: 100, y: 60, w: 100, h: 200 }, score: 0.3, tile: null };   // 頭 (150,80) は K の上
  assert.ok(g.containment(dOut.rect, K.rect) >= GUARD.skipContain);
  assert.ok(!g.rectContains(K.rect, g.headPoint(dOut.rect).x, g.headPoint(dOut.rect).y));
  assert.ok(uncoveredHeads([K, dOut], [K]).length >= 1);
  // 持ち主のある安全網は変わらない（IoU 0.5 以上で頭が顔付近。60% 以上入っていても作る）
  const owned = { rect: { x: 88, y: 100, w: 100, h: 200 }, score: 0.3, tile: null };
  assert.ok(g.containment(owned.rect, K.rect) >= GUARD.skipContain);
  const gso = uncoveredHeads([K, owned], [K]);
  assert.ok(gso.length >= 1);
  for (const q of gso) assert.deepEqual(q.owners, [0]);
});
test('タイルの内側の上辺から始まる、点数 0.4 未満で顔の無い大きな枠だけを除く。どれか 1 つ外れれば残す', async () => {
  const { largeTileEdgeDetections } = await import('../js/people.js');
  // 作業用画像 1000×750（元の写真の半分）。短い辺の下限は 1000 × 8% = 80
  const fit = { w: 1000, h: 750, scale: 0.5 };
  const lower = { x: 0, y: 375, w: 500, h: 375 };
  const mk = (rect, score = 0.3, tile = lower) => ({ rect, score, tile });
  const big = mk({ x: 100, y: 376, w: 200, h: 300 });
  const strong = mk({ x: 100, y: 376, w: 200, h: 300 }, 0.4);
  const topTile = mk({ x: 100, y: 0, w: 200, h: 300 }, 0.3, { x: 0, y: 0, w: 500, h: 375 });
  const whole = mk({ x: 100, y: 376, w: 200, h: 300 }, 0.3, null);
  const below = mk({ x: 100, y: 380, w: 200, h: 300 });
  const thin = mk({ x: 100, y: 376, w: 79, h: 300 });
  const all = [big, strong, topTile, whole, below, thin];
  assert.deepEqual([...largeTileEdgeDetections(all, [], fit)], [big]);
  // 元の写真の座標の顔の中心が枠の中にあれば残す
  const faceIn = { rect: { x: 380, y: 800, w: 40, h: 40 } };
  assert.equal(largeTileEdgeDetections([big], [faceIn], fit).size, 0);
  const faceOut = { rect: { x: 700, y: 800, w: 40, h: 40 } };
  assert.equal(largeTileEdgeDetections([big], [faceOut], fit).size, 1);
  // 顔の検出に失敗した写真（faces が null）は何も除かない
  assert.equal(largeTileEdgeDetections([big], null, fit).size, 0);
});
test('headPoint は枠の幅の中央・上から 10%', () => {
  assert.deepEqual(g.headPoint({ x: 100, y: 200, w: 50, h: 200 }), { x: 125, y: 220 });
});
test('rectFromPoints は逆向きのドラッグでも正の幅高さ', () => {
  assert.deepEqual(g.rectFromPoints({ x: 50, y: 80 }, { x: 10, y: 20 }), { x: 10, y: 20, w: 40, h: 60 });
});
test('faceRect は枠の上部中央', () => {
  assert.deepEqual(g.faceRect({ x: 100, y: 200, w: 50, h: 200 }), { x: 105, y: 200, w: 40, h: 70 });
});
test('clampRect は画像外を切る', () => {
  assert.deepEqual(g.clampRect({ x: -10, y: 90, w: 50, h: 50 }, 100, 100), { x: 0, y: 90, w: 40, h: 10 });
});

test('isDuplicate: しきい値ちょうどは、strict でなければ重複（≥）、strict なら重複でない（>）', () => {
  // IoU がちょうど 0.3（重なり 30、和 100）。含まれる割合は 30/65
  const a = { x: 0, y: 0, w: 13, h: 5 }, b = { x: 7, y: 0, w: 13, h: 5 };
  assert.equal(g.iou(a, b), g.DUPLICATE.iou);
  assert.equal(g.isDuplicate(a, b), true);
  assert.equal(g.isDuplicate(a, b, { strict: true }), false);
  // 含まれる割合がちょうど 0.6（IoU は 0.09）。どちらの向きで渡しても同じ
  const c = { x: 0, y: 0, w: 10, h: 10 }, d = { x: 0, y: 0, w: 100, h: 6 };
  assert.equal(g.containment(c, d), g.DUPLICATE.contain);
  assert.ok(g.iou(c, d) < g.DUPLICATE.iou);
  assert.equal(g.isDuplicate(c, d), true);
  assert.equal(g.isDuplicate(d, c), true);
  assert.equal(g.isDuplicate(c, d, { strict: true }), false);
  // しきい値を超えれば strict でも重複。重ならなければどちらでも重複でない
  assert.equal(g.isDuplicate(a, { ...b, x: 6 }, { strict: true }), true);
  assert.equal(g.isDuplicate(a, { ...b, x: 40 }), false);
});

test('boxesOverlap・rectsOverlap: 辺が接するだけなら inclusive のときだけ重なる。rectInside は辺が重なってもよい', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 }, touch = { x: 10, y: 0, w: 5, h: 5 }, apart = { x: 11, y: 0, w: 5, h: 5 };
  assert.equal(g.rectsOverlap(a, touch), false);
  assert.equal(g.rectsOverlap(a, touch, { inclusive: true }), true);
  assert.equal(g.rectsOverlap(a, apart, { inclusive: true }), false);
  assert.equal(g.rectsOverlap(a, { x: 9, y: 9, w: 5, h: 5 }), true);
  // 幅 0 の矩形は面積が無いので、中にあっても重ならない（iou > 0 と同じ）
  assert.equal(g.rectsOverlap(a, { x: 5, y: 2, w: 0, h: 3 }), false);
  assert.equal(g.boxesOverlap({ x0: 0, y0: 0, x1: 3, y1: 3 }, { x0: 3, y0: 3, x1: 5, y1: 5 }, { inclusive: true }), true);
  assert.equal(g.rectInside({ x: 0, y: 0, w: 10, h: 10 }, a), true);
  assert.equal(g.rectInside({ x: 1, y: 0, w: 10, h: 10 }, a), false);
});

test('smallestIndex: 点を含む（辺の上も）最小の枠。同じ面積なら先のもの。条件で絞れる', () => {
  const items = [
    { rect: { x: 0, y: 0, w: 100, h: 100 }, k: 'a' },
    { rect: { x: 10, y: 10, w: 20, h: 20 }, k: 'b' },
    { rect: { x: 10, y: 10, w: 20, h: 20 }, k: 'c' },
  ];
  assert.equal(g.smallestIndex(items, 30, 30), 1);
  assert.equal(g.smallestIndex(items, 30, 30, (it) => it.k !== 'b'), 2);
  assert.equal(g.smallestIndex(items, 50, 50), 0);
  assert.equal(g.smallestIndex(items, 101, 50), -1);
});

test('squareAround・centerOf・centerPx: 写真の中に収め、短い辺と下限で一辺を決める', () => {
  assert.deepEqual(g.squareAround(5, 50, 40, 200, 100, 8), { x: 0, y: 30, w: 40, h: 40 });
  assert.deepEqual(g.squareAround(195, 95, 40, 200, 100, 8), { x: 160, y: 60, w: 40, h: 40 });
  assert.deepEqual(g.squareAround(50, 50, 400, 200, 100, 8), { x: 0, y: 0, w: 100, h: 100 });
  assert.equal(g.squareAround(50, 50, 2, 200, 100, 8).w, 8);
  assert.deepEqual(g.centerOf({ x: 1, y: 2, w: 3, h: 5 }), { x: 2.5, y: 4.5 });
  assert.deepEqual(g.centerPx({ x: 1, y: 2, w: 3, h: 4 }), { x: 3, y: 4 });
});
