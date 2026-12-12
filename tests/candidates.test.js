import test from 'node:test';
import assert from 'node:assert/strict';
import { tapTarget, overlapsOther, pickUse, headInTop, faceHitsFace, pickAtTap } from '../js/candidates.js';
import { describePeople } from '../js/people.js';
import { SIG_BINS, MARK_HUE_BINS } from '../js/classify.js';
import { createState } from '../js/editor.js';

const sig = (weights) => Array.from({ length: SIG_BINS }, (_, i) => weights[i] ?? 0);
const hue = (weights) => Array.from({ length: MARK_HUE_BINS }, (_, i) => weights[i] ?? 0);
const AD = sig({ 18: 0.5, 48: 0.5 });   // チームの色 A＋黒
const AW = sig({ 18: 0.5, 51: 0.5 });   // チームの色 A＋白
const BK = sig({ 48: 1 });
const OT = sig({ 7: 1 });               // 別の色の服
const mark = (g, darkFrac) => ({ bright: hue({ 16: g }), dark: hue({ 16: g }), darkFrac });
const P = (torsoSig, m) => ({ rect: { x: 0, y: 0, w: 50, h: 300 }, decision: 'hide', torsoSig, bodySig: torsoSig, mark: m, small: false });
// 1: チームの色 A＋黒（タップした子） 2: チームの色 A＋黒 3: チームの色 A＋白 4: 黒 5: 別の色の服
const regions = createState([P(AD, mark(0.3, 0.5)), P(AD, mark(0.3, 0.5)), P(AW, mark(0.4, 0)), P(BK, mark(0, 0.9)), P(OT, mark(0, 0))]).regions;
const adPick = { sig: AD, bins: [15, 16, 17], level: 'bright', darkFrac: 0.5 };

test('タップで選ぶ人: 点がその人の脚の高さにある枠（後ろに立つ人）より、顔・胴体の高さにある枠を選ぶ', () => {
  const people = [
    { rect: { x: 0, y: 0, w: 120, h: 300 }, small: false, torsoSig: AD },      // 後ろの大人（点は脚の高さ）
    { rect: { x: 40, y: 230, w: 60, h: 160 }, small: false, torsoSig: AD },    // 手前の子（点は顔の高さ）
  ];
  // 小さい枠が優先されるが、それとは別に、後ろの人の枠のほうが小さくても脚の高さなら選ばない
  assert.equal(tapTarget(people, 70, 250), 1);
  const behindSmall = [{ rect: { x: 40, y: 100, w: 60, h: 150 }, small: false, torsoSig: AD }, { rect: { x: 30, y: 230, w: 90, h: 200 }, small: false, torsoSig: AD }];
  assert.equal(tapTarget(behindSmall, 70, 240), 1);   // (240-100)/150 = 0.93 → 脚
  assert.equal(tapTarget(people, 500, 500), -1);
});

test('タップした人の色の使い方: 目印があれば使う。目印の無い人は、重なりのない私服らしい枠だけ「同じ服」の色にする', () => {
  const rs = createState([P(AD, mark(0.3, 0.5)), { ...P(AD, mark(0.3, 0.5)), rect: { x: 300, y: 0, w: 50, h: 300 } },
    { ...P(AD, mark(0.3, 0.5)), rect: { x: 310, y: 20, w: 50, h: 280 } },
    { ...P(BK, mark(0, 0.9)), rect: { x: 600, y: 0, w: 50, h: 300 }, vivid: 0.3 }]).regions;
  const plain = { sig: BK, bins: null, level: null, darkFrac: 0.9 };
  assert.equal(pickUse(rs, 0, adPick), 'mark');
  assert.equal(pickUse(rs, 1, adPick), 'mark');   // 重なっていても目印はその人の胴体で確かめている
  // 重なりのない、はっきりした色の無い枠: 「同じ服」の色にする
  assert.equal(pickUse(rs, 0, plain), 'seed');
  // 重なっている枠・はっきりした色の枠: 色にしない
  assert.equal(pickUse(rs, 1, plain), 'unusable');
  assert.equal(pickUse(rs, 3, plain), 'unusable');
  assert.equal(overlapsOther(rs, 0), false);
  assert.equal(overlapsOther(rs, 1), true);
});

test('タップがその枠の脚の高さ（よけ先の無いとき）なら、目印があっても見分けに使わない', () => {
  const rs = createState([P(AD, mark(0.3, 0.5))]).regions;
  assert.equal(pickUse(rs, 0, { ...adPick, tapRelY: 0.9 }), 'unusable');
  assert.equal(pickUse(rs, 0, { ...adPick, tapRelY: 0.4 }), 'mark');
  assert.equal(pickUse(rs, 0, { sig: BK, bins: null, level: null, darkFrac: 0.9, tapRelY: 0.8 }), 'unusable');
});

test('目印の無い枠は、タップした所がほかの人の枠の中でもあれば見分けに使わない（どちらの服か分からない。サンプル写真の実数）', () => {
  // 1: 机の前に座った人の枠（点は上のほう）、2: その後ろに立つ人の枠（点は脚の高さ）。重なりは overlapsOther の基準より小さい
  const rs = createState([
    { ...P(BK, mark(0, 0.9)), rect: { x: 0, y: 130, w: 170, h: 180 } },
    { ...P(BK, mark(0, 0.9)), rect: { x: 60, y: 0, w: 115, h: 230 } },
  ]).regions;
  assert.equal(overlapsOther(rs, 0), false);
  const plain = (relX, relY) => ({ sig: BK, bins: null, level: null, darkFrac: 0.9, tapRelX: relX, tapRelY: relY });
  assert.equal(pickUse(rs, 0, plain(0.9, 0.25)), 'unusable');   // (153, 175) は立つ人の枠の中でもある
  assert.equal(pickUse(rs, 0, plain(0.15, 0.25)), 'seed');      // (25, 175) は机の枠だけ
  assert.equal(pickUse(rs, 0, { ...adPick, tapRelX: 0.9, tapRelY: 0.25 }), 'mark');   // 目印はタップした人の胴体で確かめている
});

test('目印の無い枠は、その枠の頭の所にほかの人の枠（小さい枠も含む）の頭があれば見分けに使わない（サンプル写真の CPU の実数。Task 6d）', () => {
  // 1: 自チームの子、2: 相手、3: 相手の頭に重なる小さい枠（写真の高さ 1108 の 10% 未満）
  const rs = createState([
    { ...P(BK, mark(0, 0.9)), rect: { x: 444, y: 383, w: 79, h: 185 } },
    { ...P(BK, mark(0, 0.9)), rect: { x: 486, y: 348, w: 54, h: 141 } },
    { ...P(BK, mark(0, 0.9)), rect: { x: 486, y: 353, w: 43, h: 68 }, small: true },
  ]).regions;
  // 重なりの基準（overlapsOther）はわずかに下回る（子の枠に含まれる割合 0.515・IoU 0.21）。小さい枠は重なりに数えない
  assert.equal(overlapsOther(rs, 1), false);
  const plain = (relX, relY) => ({ sig: BK, bins: null, level: null, darkFrac: 0.9, tapRelX: relX, tapRelY: relY });
  // 子の顔の右上 (503,369) のタップで相手の枠を選んだ場合: 以前は「同じ服」の種になった
  assert.equal(headInTop(rs, 1), true);
  assert.equal(pickUse(rs, 1, plain((503 - 486) / 54, (369 - 348) / 141)), 'unusable');
  // 子の枠の頭の所には、ほかの枠の頭は無い
  assert.equal(headInTop(rs, 0), false);
  // 小さい枠 #19 が出なかった分かれ方でも外れる: 相手の顔付近が子の顔付近と重なる（修正ラウンド 1、レビュー I3）
  const noSmall = rs.slice(0, 2);
  assert.equal(headInTop(noSmall, 1), false);
  assert.equal(faceHitsFace(noSmall, 1), true);
  assert.equal(pickUse(noSmall, 1, plain((503 - 486) / 54, (369 - 348) / 141)), 'unusable');
  // その代わり、顔付近が相手と重なる子も「同じ服」の種にはしない（目印が取れれば使える）
  assert.equal(faceHitsFace(rs, 0), true);
  assert.equal(pickUse(rs, 0, plain(0.5, 0.3)), 'unusable');
  // 目印が取れた人には、この条件は使わない（目印はタップした人自身の胴体で確かめている）
  assert.equal(pickUse(rs, 1, { ...adPick, tapRelX: 0.5, tapRelY: 0.3 }), 'mark');
});
test('faceHitsFace: 顔付近が離れた人・小さい枠とは重ならないとみなす', () => {
  const rs = createState([
    { ...P(BK, mark(0, 0.9)), rect: { x: 0, y: 0, w: 50, h: 300 } },
    { ...P(BK, mark(0, 0.9)), rect: { x: 60, y: 0, w: 50, h: 300 } },              // 横に並ぶ人（顔付近は重ならない）
    { ...P(BK, mark(0, 0.9)), rect: { x: 10, y: 20, w: 20, h: 40 }, small: true },  // 小さい枠は数えない
  ]).regions;
  assert.equal(faceHitsFace(rs, 0), false);
  assert.equal(faceHitsFace(rs, 1), false);
});
test('overlapsOther: 重なりの基準（geometry.js の DUPLICATE）ちょうども重なりとする（≥。顔の重複の統合は >）', () => {
  // IoU がちょうど 0.3 の 2 人
  const iou = createState([{ ...P(BK, null), rect: { x: 0, y: 0, w: 13, h: 5 } }, { ...P(BK, null), rect: { x: 7, y: 0, w: 13, h: 5 } }]).regions;
  assert.equal(overlapsOther(iou, 0), true);
  // 含まれる割合がちょうど 0.6 の 2 人
  const cont = createState([{ ...P(BK, null), rect: { x: 0, y: 0, w: 10, h: 10 } }, { ...P(BK, null), rect: { x: 0, y: 0, w: 100, h: 6 } }]).regions;
  assert.equal(overlapsOther(cont, 0), true);
  assert.equal(overlapsOther(cont, 1), true);
});
test('pickAtTap: 押した所の人がいなければ noperson。服を押せば目印の pick と人の添字を返し、pickUse でそのまま色にできる', () => {
  // 床の上に人 2 人（写真の 2 倍の縮小の画素で渡す。k = 2）。胴体はチームの色 A（合成の値）、顔は肌
  const W = 1600, H = 1000, k = 2;   // 胴体の色が写真の 1 割を超えないように（超えると床や壁とみなす）
  const data = new Uint8ClampedArray(W * H * 4);
  const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * W + x) * 4); };
  fill(0, 0, W, H, [181, 122, 67]);
  for (const x0 of [100, 500]) { fill(x0 + 60, 40, x0 + 140, 110, [240, 200, 160]); fill(x0, 110, x0 + 200, 330, [20, 120, 60]); fill(x0 + 30, 330, x0 + 170, 560, [15, 15, 18]); }
  const img = { data, width: W, height: H };
  const { dets, scene } = describePeople(img, [100, 500].map((x) => ({ rect: { x, y: 40, w: 200, h: 520 }, score: 1 })), k);
  const rs = createState(dets).regions;
  assert.equal(pickAtTap(rs, img, k, scene, 20, 20).reason, 'noperson');
  const r = pickAtTap(rs, img, k, scene, 300, 100);   // 写真の座標（縮小の画素では (600, 200)）
  assert.equal(r.reason, 'ok');
  assert.equal(r.index, 1);
  assert.ok(Math.abs(r.pick.tapRelY - (100 - 20) / 260) < 1e-9);   // 写真の座標の枠（縮小 ÷ 2）に対する高さ
  assert.equal(pickUse(rs, r.index, { ...r.pick, tapRelY: 0.9 }), 'unusable');   // 脚の高さの確かめも効く
  assert.deepEqual(r.pick.bins.map((b) => b * 10).sort((a, b) => a - b).at(0) >= 120, true);
  assert.equal(pickUse(rs, r.index, r.pick), 'mark');
  assert.equal(pickAtTap(rs, img, k, scene, 300, 50).reason, 'skin');   // 顔
});
