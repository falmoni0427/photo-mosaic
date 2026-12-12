// すりガラス風ぼかし（ガウスぼかしを 3 回の箱ぼかしで近似）と、隠す範囲への合成。
// 画像は { data: Uint8ClampedArray(RGBA), width, height }。DOM に依存しない。

import { clampRect } from './geometry.js';

export const SIGMA_PER_HEIGHT = 0.09;
export const MIN_SIGMA = 8;
export const FEATHER_RATIO = 0.3;
export const MIN_FEATHER = 2;

export function sigmaFor(rectH, imageScale) {
  return Math.max(MIN_SIGMA * imageScale, rectH * SIGMA_PER_HEIGHT);
}

// 囲んでぼかした範囲・ぼかしの四角を動かした範囲（editor.js の kind 'added'）と、四角なしの顔を隠す範囲
// （faces.js の orphanRect）の強さ。範囲の四角に area: true を付けて渡す。
// 人の式（全身の四角の高さ × 9%）は、顔や横断幕の文字をぴったり囲むと顔・文字 1 つの大きさの形が残るほど弱いので、
// 短辺に比例させる（最終レビュー I2）。上限は計算の時間のため（写真の倍率 × maxPerScale）。係数はここだけで変える。
// 縦長の囲み（見落とされた人を全身で囲む）では短辺の式が人の式より弱くなるので、人の式より弱くはしない
export const AREA_BLUR = { perShortSide: 0.25, maxPerScale: 60 };

export function areaSigmaFor(w, h, imageScale) {
  const s = Math.max(MIN_SIGMA * imageScale, Math.min(w, h) * AREA_BLUR.perShortSide);
  return Math.max(sigmaFor(h, imageScale), Math.min(AREA_BLUR.maxPerScale * imageScale, s));
}

// 標準の式（Ivan Kutskir）。幅はすべて奇数。
export function boxSizesForGauss(sigma, n = 3) {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  const sizes = [];
  for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
  return sizes;
}

// 1 チャンネル分の箱ぼかし（水平→垂直）。端は最も近い画素で埋める。
function boxPass(src, dst, w, h, r, horizontal) {
  const len = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const step = horizontal ? 1 : w;
  const lineStep = horizontal ? w : 1;
  const inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * lineStep;
    const first = src[base];
    const last = src[base + (len - 1) * step];
    let sum = first * r;
    for (let i = 0; i < r; i++) sum += src[base + Math.min(i, len - 1) * step];
    for (let i = 0; i < len; i++) {
      const add = i + r < len ? src[base + (i + r) * step] : last;
      sum += add;
      dst[base + i * step] = sum * inv;
      const sub = i - r < 0 ? first : src[base + (i - r) * step];
      sum -= sub;
    }
  }
}

function blurPlane(plane, tmp, w, h, sizes) {
  let a = plane;
  let b = tmp;
  for (const size of sizes) {
    const r = (size - 1) >> 1;
    if (r < 1) continue;
    boxPass(a, b, w, h, r, true);
    boxPass(b, a, w, h, r, false);
  }
  return a;
}

// 計算用の作業領域（Task 8b）。呼ぶたびに大きな配列を作らないように使い回す（表示の計算の途中でメモリの片付けが走って、
// タップの反応が遅れないように）。1 チャンネル分の計算は yield をはさまずに終えるので、少しずつ進める計算が交互に
// 動いても同じ領域を使ってよい。SCRATCH_MAX 画素を超える大きさ（保存の原寸の大きな範囲）は使い回さずに作る
// （大きな領域を持ち続けない）
const SCRATCH_MAX = 2_500_000;
let scratch = null;
function planes(n) {
  if (n > SCRATCH_MAX) return [new Float32Array(n), new Float32Array(n)];
  if (!scratch || scratch[0].length < n) scratch = [new Float32Array(n), new Float32Array(n)];
  return [scratch[0].subarray(0, n), scratch[1].subarray(0, n)];
}

// img.data を直接書き換える（アルファは触らない）。色の 1 チャンネルごとに yield する（表示の計算を細かく区切るため）
function* blurInPlaceSteps(img, sigma) {
  const { width: w, height: h, data } = img;
  const sizes = boxSizesForGauss(sigma, 3);
  const n = w * h;
  // 大きな範囲（使い回さない大きさ）は、この範囲の 3 チャンネルで同じ配列を使う
  const own = n > SCRATCH_MAX ? planes(n) : null;
  for (let c = 0; c < 3; c++) {
    const [plane, tmp] = own ?? planes(n);
    for (let i = 0; i < n; i++) plane[i] = data[i * 4 + c];
    const res = blurPlane(plane, tmp, w, h, sizes);
    for (let i = 0; i < n; i++) data[i * 4 + c] = res[i];
    yield;
  }
  return img;
}

export function blurImage(img, sigma) {
  const copy = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  return runSteps(blurInPlaceSteps(copy, sigma));
}

// holder: { buf } 切り抜きの配列を、同じ計算（1 つの generator）の中で使い回す（少しずつ進める計算どうしでは分ける。
// 途中で止めた別の計算の切り抜きを上書きしないように）
function cropImage(img, r, holder = null) {
  const n = r.w * r.h * 4;
  let data;
  if (holder) {
    if (!holder.buf || holder.buf.length < n) holder.buf = new Uint8ClampedArray(n);
    data = holder.buf.subarray(0, n);
  } else data = new Uint8ClampedArray(n);
  for (let y = 0; y < r.h; y++) {
    const s = ((r.y + y) * img.width + r.x) * 4;
    data.set(img.data.subarray(s, s + r.w * 4), y * r.w * 4);
  }
  return { data, width: r.w, height: r.h };
}

// 範囲の、画素の格子に合わせた矩形（左・上は切り捨て、右・下は切り上げ。写真の中に切り詰め）
function pixelRect(rect, W, H) {
  return clampRect(
    {
      x: Math.floor(rect.x),
      y: Math.floor(rect.y),
      w: Math.ceil(rect.x + rect.w) - Math.floor(rect.x),
      h: Math.ceil(rect.y + rect.h) - Math.floor(rect.y),
    },
    W,
    H,
  );
}

const grow = (c, d, W, H) => clampRect({ x: c.x - d, y: c.y - d, w: c.w + 2 * d, h: c.h + 2 * d }, W, H);
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// 隠す範囲 1 つの、画素の格子に合わせた矩形（c）と縁の帯の幅。applyHideRegions・hideAlphaAt・hideAlphaMap で
// 同じ形を使う（表示・保存と、× の後の判定・評価でぼかしの強さがずれないように）。
// くり抜き（Task 12。faces.js の facePlan）の範囲は、次の 2 つを持つ:
//   src: ぼかした絵を作る元の範囲（くり抜く前の人の四角）。かけらはその絵の一部を貼る（同じ人のかけらどうしで継ぎ目が
//        出ないように。ぼかした絵のキャッシュもくり抜く前と同じものを使う）。無ければその範囲そのもの
//   holes: その範囲のぼかしを（縁の帯もふくめて）かけない所（ぼかさない人の形）。画素の四角は keepBox と同じ四捨五入。
//          帯の届く所（ex）にかかるものだけを持つ
function rectBand(rect, W, H, imageScale) {
  const c = pixelRect(rect, W, H);
  // area: 囲んでぼかした範囲などの式（areaSigmaFor）。
  // blurH: ぼかしの強さを決める高さ（安全網の細い範囲・くり抜いたかけらは、元の高さで決める。editor.js の hideRects・
  // faces.js の facePlan）
  const sigma = rect.area ? areaSigmaFor(rect.w, rect.h, imageScale) : sigmaFor(rect.blurH ?? rect.h, imageScale);
  const feather = Math.max(MIN_FEATHER, sigma * FEATHER_RATIO);
  const fe = Math.ceil(feather);
  const ex = grow(c, fe, W, H);
  const s = rect.src ? pixelRect(rect.src, W, H) : c;
  const holes = rect.holes?.length ? rect.holes.map((h) => keepBox(h, W, H)).filter((h) => h.w > 0 && h.h > 0 && meets(h, ex)) : NO_HOLES;
  return { c, sigma, feather, ex, s, holes };
}
const NO_HOLES = Object.freeze([]);
const inHoles = (holes, x, y) => {
  for (const h of holes) if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) return true;
  return false;
};

// 矩形 c からの距離 d（チェビシェフ）での強さ。内側 1、外側の帯 [矩形, 矩形+feather] で下がる
function bandAlpha(c, feather, x, y) {
  const ox = Math.max(c.x - x, 0, x - (c.x + c.w - 1));
  const oy = Math.max(c.y - y, 0, y - (c.y + c.h - 1));
  const d = Math.max(ox, oy);
  return d === 0 ? 1 : Math.max(0, 1 - d / (feather + 1));
}

export function imageScaleOf(W) {
  return Math.max(1, W / 1477);
}

// ---- この画素で何が勝つか（Task 8b。8a レビュー M5 の 1 か所） ----
// 優先の順: 利用者の［ぼかす］（範囲に user: true。editor.js の hideRects）＞ 利用者の［ぼかさない］の範囲（keepRects。
// editor.js の kind 'keep'）＞ 自動のぼかし（そのほかの範囲: 人の四角・安全網・四角なしの顔を隠す範囲）。
// ぼかさない範囲の画素には、user でない範囲のぼかしを（縁の帯もふくめて）かけない。user の範囲は縁の帯もそのまま。
// これとは別に、範囲ごとの holes（くり抜いたぼかさない人の形。rectBand）の画素には、その範囲のぼかしをかけない。
// 表示・保存（applyHideRegions）、点の強さ（hideAlphaAt。faces.js の strengthAt → × の後の重なりの判定・評価）、
// 強さの地図（hideAlphaMap。faces.js の strengthMap → 評価）は、どれも下の layoutOf・bandWins を通す

// ぼかさない範囲 1 つが自動のぼかしを外す画素の四角（写真 W × H の中に切り詰め）。端は四捨五入で画素の格子に合わせ、
// 画素 (x, y) は c.x ≤ x < c.x + c.w かつ c.y ≤ y < c.y + c.h のとき範囲の中（縁の画素で、見えている／ぼけているの
// 判定が保存とずれないように、どの経路もこの四角を使う）
export function keepBox(r, W, H) {
  return clampRect(
    {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.x + r.w) - Math.round(r.x),
      h: Math.round(r.y + r.h) - Math.round(r.y),
    },
    W,
    H,
  );
}

// 点 (x, y)（小数でもよい。その点を含む画素で決める）が画素の四角 c の中か
const inBox = (c, x, y) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h;
const NO_KEEP = Object.freeze([]);

// 合成の設計図: ぼかす範囲ごとの帯（rectBand ＋ user）と、ぼかさない範囲の画素の四角
function layoutOf(hideRects, keepRects, W, H) {
  const imageScale = imageScaleOf(W);
  const bands = [];
  for (const rect of hideRects) {
    const b = rectBand(rect, W, H, imageScale);
    if (b.c.w > 0 && b.c.h > 0) bands.push({ ...b, user: !!rect.user });
  }
  const keep = keepRects.map((r) => keepBox(r, W, H)).filter((c) => c.w > 0 && c.h > 0);
  return { W, H, bands, keep };
}

// 帯 b が点 (x, y) にかかってよいか（利用者の［ぼかす］はどこでも、そのほかはぼかさない範囲の外だけ。どちらも
// その帯のくり抜き（holes）の外だけ）
function bandWins(L, b, x, y) {
  if (b.holes.length && inHoles(b.holes, x, y)) return false;
  return b.user || !L.keep.some((c) => inBox(c, x, y));
}

// 画素ごとの「ぼかさない範囲の中か」（W×H。範囲が無ければ null）。画素をまとめて塗るときに使う
function keepMask(L) {
  if (!L.keep.length) return null;
  const m = new Uint8Array(L.W * L.H);
  for (const c of L.keep) for (let y = c.y; y < c.y + c.h; y++) m.fill(1, y * L.W + c.x, y * L.W + c.x + c.w);
  return m;
}

// 同じ範囲の一覧（配列そのもの）で何度も点の強さを求めるとき（× の後の重なりの判定・顔の守りの地図）の設計図の覚え
const layouts = new WeakMap();
function layoutFor(rects, keepRects, W, H) {
  const c = layouts.get(rects);
  if (c && c.keepRects === keepRects && c.W === W && c.H === H) return c.L;
  const L = layoutOf(rects, keepRects, W, H);
  layouts.set(rects, { keepRects, W, H, L });
  return L;
}

// 点 (x, y) のぼかしの強さ（0〜1）。applyHideRegions が画素 (x, y) にかける強さと同じ。
// 範囲の一覧は変えずに渡す（同じ配列なら設計図を作り直さない）
export function hideAlphaAt(rects, x, y, W, H, keepRects = NO_KEEP) {
  const L = layoutFor(rects, keepRects, W, H);
  let a = 0;
  for (const b of L.bands) {
    if (!bandWins(L, b, x, y)) continue;
    const v = bandAlpha(b.c, b.feather, x, y);
    if (v > a) a = v;
    if (a >= 1) break;
  }
  return a;
}

// 行 y にかかるくり抜き（無ければ null）と、その行の x がくり抜きの中か
function holesOnRow(holes, y) {
  if (!holes.length) return null;
  const r = holes.filter((h) => y >= h.y && y < h.y + h.h);
  return r.length ? r : null;
}
function inRowHoles(row, x) {
  for (const h of row) if (x >= h.x && x < h.x + h.w) return true;
  return false;
}

// 画像全体のぼかしの強さ（Float32Array、W×H）。評価で使う
export function hideAlphaMap(W, H, rects, keepRects = []) {
  const a = new Float32Array(W * H);
  const L = layoutOf(rects, keepRects, W, H);
  const mask = keepMask(L);
  for (const b of L.bands) {
    const { c, feather, ex, holes } = b;
    const skipKept = mask && !b.user;
    for (let y = ex.y; y < ex.y + ex.h; y++) {
      const rowHoles = holesOnRow(holes, y);
      for (let x = ex.x; x < ex.x + ex.w; x++) {
        const i = y * W + x;
        if (skipKept && mask[i]) continue;
        if (rowHoles && inRowHoles(rowHoles, x)) continue;
        const v = bandAlpha(c, feather, x, y);
        if (v > a[i]) a[i] = v;
      }
    }
  }
  return a;
}

// ---- 範囲ごとのぼかした絵のキャッシュ（Task 8b。四角の × などの操作を貼る・はがすだけにする） ----
// 範囲 1 つのぼかした絵は、元の画素・元の範囲（src。無ければ範囲そのもの）の画素の四角 s・σ だけで決まる（ほかの範囲・
// ぼかさない範囲・くり抜きに依らない）。そこで、s の縁の帯までの部分（ex）を { ex, data } として覚えておき、同じ範囲
// （とその範囲のかけら）をもう一度合成するときは計算せずに使う。
// 合成の結果はキャッシュがあってもなくても 1 画素も変わらない。キャッシュは同じ画像（img）にだけ使う（呼ぶ側が
// 画像ごとに作る。render.js の makePreview）。maxBytes を超えたら、長く使っていないものから捨てる
export function createBlurCache(maxBytes = 48 * 1024 * 1024) {
  const map = new Map();
  let bytes = 0;
  return {
    get(key) {
      const v = map.get(key);
      if (v) { map.delete(key); map.set(key, v); }
      return v;
    },
    set(key, v) {
      if (map.has(key)) bytes -= map.get(key).data.byteLength;
      map.delete(key);
      map.set(key, v);
      bytes += v.data.byteLength;
      for (const [k, old] of map) {
        if (bytes <= maxBytes || k === key) break;
        map.delete(k);
        bytes -= old.data.byteLength;
      }
    },
    has: (key) => map.has(key),
    get size() { return map.size; },
    get bytes() { return bytes; },
    clear() { map.clear(); bytes = 0; },
  };
}

const bandKey = (b) => `${b.s.x},${b.s.y},${b.s.w},${b.s.h},${b.sigma}`;

// 帯 b のぼかした絵（元の範囲 s の縁の帯までの部分 ex）。cache があれば使い、無ければ作って入れる（作る間は色ごとに yield）
function* bandImageSteps(img, b, cache, holder = null) {
  const key = cache && bandKey(b);
  const hit = cache?.get(key);
  if (hit) return hit;
  const { width: W, height: H } = img;
  const { s, sigma, feather } = b;
  const pad = Math.ceil(3 * sigma);
  const crop = grow(s, pad, W, H);
  const blurred = yield* blurInPlaceSteps(cropImage(img, crop, holder), sigma);
  // 矩形の内側は完全にぼかし（a=1）、feather の傾斜は外側の帯 [矩形, 矩形+feather] に置く。
  // 帯は画像と crop（pad=3σ > feather）の中に収める
  const ex = grow(s, Math.ceil(feather), W, H);
  const data = new Uint8ClampedArray(ex.w * ex.h * 4);
  for (let y = 0; y < ex.h; y++) {
    const s = ((ex.y + y - crop.y) * crop.w + (ex.x - crop.x)) * 4;
    data.set(blurred.data.subarray(s, s + ex.w * 4), y * ex.w * 4);
  }
  const v = { ex, data };
  if (cache) cache.set(key, v);
  return v;
}

// 範囲（hideRects）のぼかした絵を、まだキャッシュに無いものだけ先に作る（1 つ作るごとに yield。写真を開いた後の
// 空いている時間に、人の四角をぼかす・ぼかさないに関わらず作っておく）
export function* prepareBands(img, hideRects, cache) {
  const L = layoutOf(hideRects, [], img.width, img.height);
  const holder = {};
  for (const b of L.bands) {
    if (cache.has(bandKey(b))) continue;
    yield* bandImageSteps(img, b, cache, holder);
  }
}

// 帯 b を out に貼る。矩形の内側（強さ 1）はぼかした絵の行をそのまま写し（アルファもぼかす前と同じ値なので、
// 画素ごとに色だけを写すのと 1 画素も変わらない）、縁の帯だけ画素ごとに混ぜる。skip（W×H。1 の画素は貼らない）と
// 帯のくり抜き（holes）の画素は、内側も飛ばして写す。ぼかした絵（band）は元の範囲 s の帯までの部分（b の帯 ex を含む）
function paintBand(out, W, b, band, skip) {
  const { c, feather, ex } = b;
  const { ex: bx, data: blurred } = band;
  const d = out.data;
  const cx1 = c.x + c.w, cy1 = c.y + c.h;
  for (let y = ex.y; y < ex.y + ex.h; y++) {
    const inner = y >= c.y && y < cy1;
    const rowS = (y - bx.y) * bx.w - bx.x;
    const rowHoles = holesOnRow(b.holes, y);
    const blocked = skip || rowHoles
      ? (x) => (skip && skip[y * W + x]) || (rowHoles && inRowHoles(rowHoles, x))
      : null;
    for (let x = ex.x; x < ex.x + ex.w;) {
      if (inner && x >= c.x && x < cx1) {
        // 内側の行: 飛ばす画素の無い続きの所をまとめて写す
        let x1 = cx1;
        if (blocked) {
          if (blocked(x)) { x++; continue; }
          let e = x + 1;
          while (e < cx1 && !blocked(e)) e++;
          x1 = e;
        }
        const s = (rowS + x) * 4;
        d.set(blurred.subarray(s, s + (x1 - x) * 4), (y * W + x) * 4);
        x = x1;
        continue;
      }
      if (!(blocked && blocked(x))) {
        const a = bandAlpha(c, feather, x, y);
        if (a > 0) {
          const o = (y * W + x) * 4;
          const s = (rowS + x) * 4;
          if (a >= 1) {
            d[o] = blurred[s];
            d[o + 1] = blurred[s + 1];
            d[o + 2] = blurred[s + 2];
          } else {
            d[o] = d[o] * (1 - a) + blurred[s] * a;
            d[o + 1] = d[o + 1] * (1 - a) + blurred[s + 1] * a;
            d[o + 2] = d[o + 2] * (1 - a) + blurred[s + 2] * a;
          }
        }
      }
      x++;
    }
  }
}

// 少しずつ進める合成（applyHideRegions の中身）。ぼかした絵を 1 つ作るごと・貼るごとに yield し、最後に結果を返す。
// 表示（ui/editor.js）は、途中で状態が変わったらこの続きを捨てて、最後の状態だけを作り直す
// （Task 12 で、顔の楕円の中のぼかしを弱める restore をなくした。枠の中は必ずぼける）
// into: 結果を書く配列（img と同じ大きさ。表示で毎回大きな配列を作らないように使い回す）。無ければ作る
export function* hideRegionsSteps(img, hideRects, keepRects = [], cache = null, into = null) {
  const { width: W, height: H } = img;
  let data;
  if (into && into.length === img.data.length) { into.set(img.data); data = into; } else data = new Uint8ClampedArray(img.data);
  const out = { data, width: W, height: H };
  const L = layoutOf(hideRects, keepRects, W, H);
  const mask = keepMask(L);

  // 範囲ごとに元の画像をその強さでぼかし、内側を置き換える。重なった所は後で処理した範囲の強さになるので、
  // 弱い（σ の小さい）順に処理して、どの重なりでも強いほうが残るようにする（最終レビュー C1）。
  // 同じ σ の範囲は渡された順のまま（sort は安定）
  const bands = [...L.bands].sort((a, b) => a.sigma - b.sigma);
  const holder = {};
  for (const b of bands) {
    const band = yield* bandImageSteps(img, b, cache, holder);
    paintBand(out, W, b, band, mask && !b.user ? mask : null);
    yield;
  }
  return out;
}

// 少しずつ進める計算（generator）を最後まで回して結果を返す
export function runSteps(it) {
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

// 隠す範囲をぼかした画像（img は変えない）。keepRects: ぼかさない範囲（上の優先の順）。cache: createBlurCache
export function applyHideRegions(img, hideRects, keepRects = [], cache = null) {
  return runSteps(hideRegionsSteps(img, hideRects, keepRects, cache));
}
