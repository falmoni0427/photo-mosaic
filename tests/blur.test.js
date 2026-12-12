import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../js/blur.js';

function checker(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = ((x >> 2) + (y >> 2)) % 2 ? 255 : 0;
    data.set([v, v, v, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}
const px = (img, x, y) => img.data[(y * img.width + x) * 4];

test('sigmaFor は下限を守り、人の高さに比例する', () => {
  assert.equal(b.sigmaFor(50, 1), 8);
  assert.ok(Math.abs(b.sigmaFor(200, 1) - 18) < 1e-9);
  assert.ok(b.sigmaFor(50, 2.7) >= 8 * 2.7);
});
test('blurH があれば、ぼかしの強さはその高さで決める（細い安全網の範囲も元の人の大きさに見合う強さ）', () => {
  // 縞の幅 4px の市松は σ=8 でも灰色になるので、縞の幅を広くした画像で強さの違いを見る
  const w = 200, h = 200;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (x >> 4) % 2 ? 255 : 0;
    data.set([v, v, v, 255], (y * w + x) * 4);
  }
  const img = { data, width: w, height: h };
  const thin = { x: 40, y: 90, w: 120, h: 12 };
  const weak = b.applyHideRegions(img, [thin], []);
  const strong = b.applyHideRegions(img, [{ ...thin, blurH: 400 }], []);
  const spread = (o) => { let lo = 255, hi = 0; for (let x = 60; x < 140; x++) { const v = px(o, x, 96); lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
  assert.ok(spread(strong) < spread(weak), `強いほうが縞が残らない: ${spread(strong)} / ${spread(weak)}`);
});
test('ぼかした範囲は市松模様が平均化され、範囲外は元のまま', () => {
  const img = checker(200, 200);
  const out = b.applyHideRegions(img, [{ x: 50, y: 50, w: 100, h: 100 }], []);
  const v = px(out, 100, 100);
  assert.ok(v > 90 && v < 165, `中心は灰色になるはず: ${v}`);
  assert.equal(px(out, 10, 10), px(img, 10, 10));
});
test('除外範囲は隠す範囲の中でも元のまま', () => {
  const img = checker(200, 200);
  const out = b.applyHideRegions(img, [{ x: 0, y: 0, w: 200, h: 200 }], [{ x: 90, y: 90, w: 20, h: 20 }]);
  for (const [x, y] of [[90, 90], [100, 100], [109, 109]]) assert.equal(px(out, x, y), px(img, x, y));
});
test('元画像は変更しない', () => {
  const img = checker(64, 64);
  const copy = new Uint8ClampedArray(img.data);
  b.applyHideRegions(img, [{ x: 0, y: 0, w: 64, h: 64 }], []);
  assert.deepEqual(img.data, copy);
});
test('boxSizesForGauss は奇数幅 n 個を返す', () => {
  const s = b.boxSizesForGauss(18, 3);
  assert.equal(s.length, 3);
  for (const w of s) assert.equal(w % 2, 1);
});
test('不透明な入力のアルファは 255 のまま', () => {
  const img = checker(100, 100);
  const out = b.applyHideRegions(img, [{ x: 20, y: 20, w: 60, h: 60 }], []);
  for (let i = 3; i < out.data.length; i += 4) assert.equal(out.data[i], 255);
});
test('矩形の内側は縁の 1 画素目から完全にぼかし、feather は外側の帯に置く', () => {
  const img = checker(200, 200);
  const out = b.applyHideRegions(img, [{ x: 50, y: 50, w: 100, h: 100 }], []);
  const sigma = b.sigmaFor(100, 1);
  const feather = Math.max(b.MIN_FEATHER, sigma * b.FEATHER_RATIO);
  const full = b.blurImage(img, sigma);
  // 内側の縁（d=0）は完全にぼけた値（crop 端のクランプ差だけ許容）
  for (const [x, y] of [[50, 100], [149, 100], [100, 50], [100, 149]]) {
    assert.ok(Math.abs(px(out, x, y) - px(full, x, y)) <= 3, `内側の縁 (${x},${y})`);
  }
  // 外側 1 画素は元画像とぼかしの間
  const o = px(out, 49, 100);
  const lo = Math.min(px(img, 49, 100), px(full, 49, 100));
  const hi = Math.max(px(img, 49, 100), px(full, 49, 100));
  assert.ok(o > lo && o < hi, `外側の帯は途中の値: ${o}`);
  // feather+1 以上外側は元のまま
  const far = 50 - Math.ceil(feather + 1);
  assert.equal(px(out, far, 100), px(img, far, 100));
  assert.equal(px(out, 100, 150 + Math.ceil(feather + 1)), px(img, 100, 150 + Math.ceil(feather + 1)));
});
test('重なる 2 つの隠す範囲のどちらの内側にも元の市松は残らない', () => {
  const img = checker(200, 200);
  const rects = [{ x: 20, y: 20, w: 100, h: 100 }, { x: 80, y: 80, w: 100, h: 100 }];
  const out = b.applyHideRegions(img, rects, []);
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const v = px(out, x, y);
      assert.ok(v > 90 && v < 165, `(${x},${y}) が灰色でない: ${v}`);
    }
  }
});
// 市松（マスの一辺 cell、マスの角を (x0, y0) にそろえる）
function checkerAt(w, h, cell, x0 = 0, y0 = 0) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (Math.floor((x - x0) / cell) + Math.floor((y - y0) / cell)) % 2 ? 255 : 0;
    data.set([v, v, v, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}
// 範囲の中の明暗の標準偏差
function spreadIn(img, r) {
  let n = 0, s = 0, s2 = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const v = px(img, x, y);
    n++; s += v; s2 += v * v;
  }
  return Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
}

test('重なった大小の範囲: どちらの順で渡しても、重なった所は強いほう（大きい範囲）のぼかしのまま（最終レビュー C1）', () => {
  const img = checkerAt(600, 900, 40);
  const big = { x: 50, y: 50, w: 500, h: 800 };     // σ 72
  const small = { x: 200, y: 200, w: 70, h: 120 };   // σ 10.8（大きい範囲の中）
  assert.ok(b.sigmaFor(big.h, 1) > b.sigmaFor(small.h, 1) * 5);
  const only = b.applyHideRegions(img, [big], []);
  const fe = Math.ceil(b.sigmaFor(small.h, 1) * b.FEATHER_RATIO) + 1;
  for (const order of [[big, small], [small, big]]) {
    const out = b.applyHideRegions(img, order, []);
    // 小さい範囲とその縁の帯（大きい範囲の内側）は、大きい範囲だけのときと 1 画素も違わない
    for (let y = small.y - fe; y < small.y + small.h + fe; y++) for (let x = small.x - fe; x < small.x + small.w + fe; x++) {
      assert.equal(px(out, x, y), px(only, x, y), `(${x},${y}) ${order[0] === big ? '大→小' : '小→大'}`);
    }
    assert.ok(spreadIn(out, small) < 3, `模様が残らない: ${spreadIn(out, small).toFixed(1)}`);
  }
  // 部分的に重なる範囲でも、重なった所は強いほうと同じ
  const side = { x: 500, y: 300, w: 90, h: 110 };
  const out2 = b.applyHideRegions(img, [big, side], []);
  for (let y = side.y; y < side.y + side.h; y++) for (let x = side.x; x < big.x + big.w; x++) {
    assert.equal(px(out2, x, y), px(only, x, y), `(${x},${y})`);
  }
});

test('囲んでぼかした範囲（area）は短辺に比例する強さで、顔の半分ほどの形（囲みの高さの 40%）が残らない（最終レビュー I2）', () => {
  assert.equal(b.areaSigmaFor(100, 24, 1), b.MIN_SIGMA, '下限は人と同じ');
  assert.equal(b.areaSigmaFor(400, 200, 1), 200 * b.AREA_BLUR.perShortSide);
  assert.equal(b.areaSigmaFor(2000, 600, 1), b.AREA_BLUR.maxPerScale, '短辺の式の上限は写真の倍率 × maxPerScale');
  assert.equal(b.areaSigmaFor(4000, 600, 2), b.AREA_BLUR.maxPerScale * 2);
  // 縦長の囲み（見落とされた人を全身で囲む）でも、人の式より弱くしない
  for (const [w, h] of [[80, 400], [100, 400], [60, 900], [1400, 1100]]) {
    assert.ok(b.areaSigmaFor(w, h, 1) >= b.sigmaFor(h, 1), `${w}×${h}`);
  }
  for (const side of [60, 120, 200, 300]) {
    for (const w of [side, side * 3]) {
      const r = { x: 300, y: 200, w, h: side };
      const img = checkerAt(1400, 900, Math.round(side * 0.4), r.x, r.y);
      const before = spreadIn(img, r);
      const area = spreadIn(b.applyHideRegions(img, [{ ...r, area: true }], []), r) / before;
      const person = spreadIn(b.applyHideRegions(img, [r], []), r) / before;
      assert.ok(area < 0.06, `${w}×${side}: 囲んだ範囲の中に ${(area * 100).toFixed(1)}% 残る`);
      assert.ok(person > 0.25, `${w}×${side}: 比べる人の式（${(person * 100).toFixed(1)}%）が弱くない（テストの前提）`);
    }
  }
});

test('顔の確認シートのタップで足す範囲（顔の 3 倍の四角）も、顔の大きさの模様が残らない', () => {
  const face = { x: 400, y: 300, w: 40, h: 46 };
  const r = { x: face.x - 46, y: face.y - 46, w: face.w + 92, h: face.h + 92 };
  const img = checkerAt(1000, 800, Math.round(face.h / 2), face.x, face.y);
  const before = spreadIn(img, face);
  const area = spreadIn(b.applyHideRegions(img, [{ ...r, area: true }], []), face) / before;
  assert.ok(area < 0.05, `顔の中に ${(area * 100).toFixed(1)}% 残る`);
});

test('feather の外側の帯に掛かる除外範囲も元のまま（1 画素も違わない）', () => {
  const img = checker(200, 200);
  const ex = { x: 44, y: 90, w: 10, h: 20 };
  const out = b.applyHideRegions(img, [{ x: 50, y: 50, w: 100, h: 100 }], [ex]);
  for (let y = ex.y; y < ex.y + ex.h; y++) for (let x = ex.x; x < ex.x + ex.w; x++) {
    assert.equal(px(out, x, y), px(img, x, y), `(${x},${y})`);
  }
});
test('ぼかさない範囲は自動のぼかしだけを外し、利用者の［ぼかす］（user）は縁の帯もふくめて外さない（Task 8b）', () => {
  const img = checker(200, 200);
  const keep = { x: 40, y: 40, w: 120, h: 120 };
  const auto = { x: 0, y: 0, w: 200, h: 200 };
  const user = { x: 80, y: 80, w: 30, h: 30, area: true, user: true };
  const out = b.applyHideRegions(img, [auto, user], [keep]);
  const onlyUser = b.applyHideRegions(img, [user], []);
  // ぼかさない範囲の中: 利用者の範囲とその縁の帯は、利用者の範囲だけのときと同じ。ほかは元の写真
  for (let y = keep.y; y < keep.y + keep.h; y++) for (let x = keep.x; x < keep.x + keep.w; x++) {
    assert.equal(px(out, x, y), px(onlyUser, x, y), `(${x},${y})`);
  }
  assert.equal(px(out, 50, 50), px(img, 50, 50));
  // ぼかさない範囲の外は自動のぼかしのまま
  const onlyAuto = b.applyHideRegions(img, [auto], []);
  assert.equal(px(out, 10, 10), px(onlyAuto, 10, 10));
  // 点の強さ・地図も同じ決まり
  const map = b.hideAlphaMap(200, 200, [auto, user], [keep]);
  for (const [x, y] of [[50, 50], [90, 90], [111, 95], [10, 10], [39, 100], [40, 100]]) {
    assert.ok(Math.abs(b.hideAlphaAt([auto, user], x, y, 200, 200, [keep]) - map[y * 200 + x]) < 1e-6, `(${x},${y})`);
  }
  assert.equal(map[50 * 200 + 50], 0);
  assert.equal(map[90 * 200 + 90], 1);
  assert.ok(map[95 * 200 + 111] > 0 && map[95 * 200 + 111] < 1, '利用者の範囲の縁の帯');
  assert.equal(map[10 * 200 + 10], 1);
});
test('範囲ごとのぼかした絵のキャッシュ: あってもなくても 1 画素も変わらない。先に作っておけば合成で作らない', () => {
  const img = checkerAt(300, 240, 7);
  const rects = [{ x: 10, y: 10, w: 80, h: 120 }, { x: 60, y: 40, w: 90, h: 160, user: true }, { x: 200, y: 20, w: 50, h: 50, area: true }, { x: 150, y: 150, w: 30, h: 10, blurH: 300 }];
  const keep = [{ x: 70, y: 60, w: 60, h: 60 }];
  const plain = b.applyHideRegions(img, rects, keep);
  const cache = b.createBlurCache();
  for (const round of [1, 2]) {
    const out = b.applyHideRegions(img, rects, keep, cache);
    assert.deepEqual(out.data, plain.data, `${round} 回目`);
  }
  assert.equal(cache.size, rects.length);
  // 先に作る（prepareBands）: 色ごとに yield（範囲 1 つで 3 回）。作ったものは作り直さない
  const c2 = b.createBlurCache();
  const steps = [...b.prepareBands(img, rects, c2)];
  assert.equal(steps.length, rects.length * 3);
  assert.equal([...b.prepareBands(img, rects, c2)].length, 0);
  assert.deepEqual(b.applyHideRegions(img, rects.slice(1), keep, c2).data, b.applyHideRegions(img, rects.slice(1), keep).data);
  // 容量を超えたら古いものから捨てる（結果は変わらない）
  const tiny = b.createBlurCache(1);
  assert.deepEqual(b.applyHideRegions(img, rects, keep, tiny).data, plain.data);
  assert.ok(tiny.size <= 1);
});
test('少しずつ進める合成（hideRegionsSteps）は、最後まで回すと applyHideRegions と同じ', () => {
  const img = checkerAt(120, 90, 5);
  const rects = [{ x: 10, y: 10, w: 40, h: 50 }, { x: 30, y: 20, w: 60, h: 40, area: true }];
  const it = b.hideRegionsSteps(img, rects, []);
  let n = 0, r;
  while (!(r = it.next()).done) n++;
  assert.equal(n, rects.length * 4, '範囲ごとに、ぼかす色 3 回と貼る 1 回');
  assert.deepEqual(r.value.data, b.applyHideRegions(img, rects, []).data);
  // キャッシュがあれば貼るだけ（範囲ごとに 1 回）
  const cache = b.createBlurCache();
  b.applyHideRegions(img, rects, [], cache);
  assert.equal([...b.hideRegionsSteps(img, rects, [], cache)].length, rects.length);
});

// ---- くり抜き（Task 12。faces.js の facePlan が作る src・holes） ----
test('くり抜き: holes の中には、その範囲のぼかしが縁の帯もふくめてかからず、外は元の範囲と同じ（表示・地図・点の強さがそろう）', () => {
  const W = 200, H = 160;
  const img = checkerAt(W, H, 5);
  const whole = { x: 20, y: 20, w: 140, h: 120 };
  const hole = { x: 60.4, y: 50.6, w: 40.3, h: 90 };
  // 穴の左と右のかけら（元の四角の絵を貼る）。穴の上の帯も
  const pieces = [
    { x: 20, y: 20, w: 140, h: 30.6 }, { x: 20, y: 20, w: 40.4, h: 120 }, { x: 100.7, y: 20, w: 59.3, h: 120 },
  ].map((p) => ({ ...p, blurH: whole.h, src: whole, holes: [hole] }));
  const out = b.applyHideRegions(img, pieces, []);
  const full = b.applyHideRegions(img, [whole], []);
  const map = b.hideAlphaMap(W, H, pieces);
  const hb = b.keepBox(hole, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const inHole = x >= hb.x && x < hb.x + hb.w && y >= hb.y && y < hb.y + hb.h;
      assert.ok(Math.abs(map[y * W + x] - b.hideAlphaAt(pieces, x, y, W, H)) < 1e-6, `地図と点 (${x},${y})`);
      if (inHole) {
        assert.equal(map[y * W + x], 0, `穴の中 (${x},${y})`);
        assert.equal(out.data[i], img.data[i], `穴の中は元のまま (${x},${y})`);
      } else if (x >= 20 && x < 160 && y >= 20 && y < 140) {
        // 穴の外の元の四角の中は、元の四角をそのままぼかしたのと同じ画素（かけらの継ぎ目が無い）
        assert.equal(map[y * W + x], 1, `穴の外 (${x},${y})`);
        assert.equal(out.data[i], full.data[i], `元の四角と同じ (${x},${y})`);
      }
    }
  }
  // かけらは元の四角のぼかした絵を使う（キャッシュは 1 つ）
  const cache = b.createBlurCache();
  b.applyHideRegions(img, [whole], [], cache);
  assert.equal(cache.size, 1);
  assert.deepEqual(b.applyHideRegions(img, pieces, [], cache).data, out.data);
  assert.equal(cache.size, 1, 'かけらで別の絵を作った');
});
test('画像の端に接する隠す範囲は端の画素まで完全にぼかす', () => {
  const img = checker(200, 200);
  const out = b.applyHideRegions(img, [{ x: 0, y: 0, w: 100, h: 100 }], []);
  for (const [x, y] of [[0, 0], [0, 50], [50, 0], [1, 1], [0, 3]]) {
    const v = px(out, x, y);
    assert.ok(v > 70 && v < 185, `端 (${x},${y}) が灰色でない: ${v}`);
  }
});
