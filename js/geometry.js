// 矩形計算。Rect は { x, y, w, h }（ピクセル）。DOM に依存しない純粋関数だけを置く。

export function fitWithin(w, h, maxSide) {
  const long = Math.max(w, h);
  if (long <= maxSide) return { w, h, scale: 1 };
  const scale = maxSide / long;
  return { w: Math.round(w * scale), h: Math.round(h * scale), scale };
}

export function fitPixels(w, h, maxPixels) {
  if (w * h <= maxPixels) return { w, h, scale: 1 };
  const scale = Math.sqrt(maxPixels / (w * h));
  // 切り捨てて、丸めで上限を超えないようにする
  return { w: Math.floor(w * scale), h: Math.floor(h * scale), scale };
}

export function area(r) {
  return r.w * r.h;
}

export function clampRect(r, w, h) {
  const x1 = Math.max(0, r.x);
  const y1 = Math.max(0, r.y);
  const x2 = Math.min(w, r.x + r.w);
  const y2 = Math.min(h, r.y + r.h);
  return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
}

export function makeTiles(w, h, cols, rows, overlap) {
  const cw = w / cols;
  const ch = h / rows;
  const padX = cw * overlap;
  const padY = ch * overlap;
  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x1 = Math.max(0, Math.floor(col * cw - padX));
      const y1 = Math.max(0, Math.floor(row * ch - padY));
      const x2 = Math.min(w, Math.ceil((col + 1) * cw + padX));
      const y2 = Math.min(h, Math.ceil((row + 1) * ch + padY));
      tiles.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
  }
  return tiles;
}

function intersectionArea(a, b) {
  const iw = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const ih = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return iw > 0 && ih > 0 ? iw * ih : 0;
}

// 矩形の範囲を端の座標で表したもの（{ x0, y0, x1, y1 }）。楕円の外接四角・点の周りの正方形・画素の添字の四角も
// この形にして boxesOverlap で比べる（端の計算を書き換えずに、重なりの判定を 1 つにするため）
export function boxOf(r) {
  return { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
}

// 2 つの範囲が重なるか。inclusive: 辺が接するだけでも重なりとする（ほかの計算を省くための絞り込みや、画素の添字の
// 四角に使う）。inclusive でなければ、重なりの面積が 0 より大きいとき（iou > 0 と同じ）
export function boxesOverlap(a, b, { inclusive = false } = {}) {
  if (inclusive) return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
  return Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
}

export function rectsOverlap(a, b, opts) {
  return boxesOverlap(boxOf(a), boxOf(b), opts);
}

// a が b の中に完全に入っている（辺が重なってもよい）
export function rectInside(a, b) {
  return a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
}

export function iou(a, b) {
  const inter = intersectionArea(a, b);
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

export function containment(inner, outer) {
  const a = area(inner);
  return a > 0 ? intersectionArea(inner, outer) / a : 0;
}

// 同じ人・同じ顔の重複とみなす重なり（IoU か、どちらかがもう一方に含まれる割合）。
// 候補の「ほかの人と重なっている枠」（candidates.js の overlapsOther）と、顔の検出の重複の統合（faces.js の
// mergeFaces）が同じ値を使う。片方だけ変えて、重なった他人を別の人として扱う側に崩れないように 1 か所に置く
export const DUPLICATE = { iou: 0.3, contain: 0.6 };

// a と b が重複か。strict: しきい値ちょうどは重複にしない（>）。strict でなければ、ちょうどでも重複（≥）。
// overlapsOther は ≥（重なりを広めにとって見分けに使わない側）、mergeFaces は >（試作3 のとおり）
export function isDuplicate(a, b, { iou: iouMin = DUPLICATE.iou, contain = DUPLICATE.contain, strict = false } = {}) {
  const over = strict ? (v, t) => v > t : (v, t) => v >= t;
  return over(iou(a, b), iouMin) || over(containment(a, b), contain) || over(containment(b, a), contain);
}

export function mergeDetections(dets, { iouThreshold, containThreshold }) {
  const sorted = [...dets].sort((p, q) => q.score - p.score);
  const kept = [];
  for (const d of sorted) {
    const duplicate = kept.some((k) => {
      if (iou(d.rect, k.rect) >= iouThreshold) return true;
      const smaller = area(d.rect) <= area(k.rect) ? d.rect : k.rect;
      const larger = smaller === d.rect ? k.rect : d.rect;
      return containment(smaller, larger) >= containThreshold;
    });
    if (!duplicate) kept.push(d);
  }
  return kept;
}

// d が接しているタイルの内側の辺（画像の外周でない辺）ごとに、「その辺の外まで伸びているか」を調べる関数を返す
function innerEdgesTouched(d, w, h, eps) {
  const t = d.tile, r = d.rect;
  if (!t) return [];
  const edges = [];
  if (t.x > 0 && r.x <= t.x + eps) edges.push((o) => o.x < t.x - eps);
  if (t.y > 0 && r.y <= t.y + eps) edges.push((o) => o.y < t.y - eps);
  if (t.x + t.w < w && r.x + r.w >= t.x + t.w - eps) edges.push((o) => o.x + o.w > t.x + t.w + eps);
  if (t.y + t.h < h && r.y + r.h >= t.y + t.h - eps) edges.push((o) => o.y + o.h > t.y + t.h + eps);
  return edges;
}

// タイルの内側の辺で切れた人の切れ端（上半身だけ・脚だけ）を捨てる。d.tile は検出したタイルの矩形（全体なら null）。
// 切れ端とみなすのは、より大きい枠に covered 以上含まれ、しかもその枠が切れ端の接する内側の辺の
// 外まで伸びている（＝辺で切られた続きを持っている）場合だけ。タイルの辺の近くに立つ別の人を消さないため
export function dropTileFragments(dets, w, h, { covered, eps }) {
  return dets.filter((d) => {
    const edges = innerEdgesTouched(d, w, h, eps);
    if (edges.length === 0) return true;
    return !dets.some((o) => o !== d && area(o.rect) > area(d.rect) &&
      containment(d.rect, o.rect) >= covered && edges.some((past) => past(o.rect)));
  });
}

export function scaleRect(r, s) {
  return { x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s };
}

export function rectFromPoints(p1, p2) {
  return {
    x: Math.min(p1.x, p2.x),
    y: Math.min(p1.y, p2.y),
    w: Math.abs(p1.x - p2.x),
    h: Math.abs(p1.y - p2.y),
  };
}

export function rectContains(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// 点 (x, y) を含む（辺の上も含む）もののうち、矩形の面積が最小のものの添字（無ければ -1）。同じ面積なら先のもの。
// items は { rect } の並び。pred で対象を絞る。タップで選ぶ人（viewport.js の smallestAt・
// candidates.js の tapTarget）と、評価の採点で同じ選び方を使う
export function smallestIndex(items, x, y, pred = () => true) {
  let best = -1;
  items.forEach((it, i) => {
    if (!pred(it) || !rectContains(it.rect, x, y)) return;
    if (best < 0 || area(it.rect) < area(items[best].rect)) best = i;
  });
  return best;
}

export function centerOf(r) {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

// 矩形の中心の画素（四捨五入）。顔の中心の強さを見るときに使う
export function centerPx(r) {
  const c = centerOf(r);
  return { x: Math.round(c.x), y: Math.round(c.y) };
}

// (cx, cy) を中心にした一辺 side の正方形を、写真（W × H）の中に収めたもの。一辺は写真の短い辺までに縮め、
// minSide より小さくしない。写真の外にはみ出す向きは、中心をずらして中に入れる
export function squareAround(cx, cy, side, W, H, minSide) {
  const s = Math.max(minSide, Math.min(side, W, H));
  return { x: Math.min(Math.max(0, cx - s / 2), W - s), y: Math.min(Math.max(0, cy - s / 2), H - s), w: s, h: s };
}

// a から b を差し引いた残り（重ならなければ [a]、b が a を覆えば []。上・下・左・右の最大 4 つの矩形）
export function subtractRect(a, b) {
  const ix0 = Math.max(a.x, b.x), iy0 = Math.max(a.y, b.y);
  const ix1 = Math.min(a.x + a.w, b.x + b.w), iy1 = Math.min(a.y + a.h, b.y + b.h);
  if (ix0 >= ix1 || iy0 >= iy1) return [a];
  const out = [];
  if (iy0 > a.y) out.push({ x: a.x, y: a.y, w: a.w, h: iy0 - a.y });
  if (iy1 < a.y + a.h) out.push({ x: a.x, y: iy1, w: a.w, h: a.y + a.h - iy1 });
  if (ix0 > a.x) out.push({ x: a.x, y: iy0, w: ix0 - a.x, h: iy1 - iy0 });
  if (ix1 < a.x + a.w) out.push({ x: ix1, y: iy0, w: a.x + a.w - ix1, h: iy1 - iy0 });
  return out;
}

// ---- 四角の和の形（Task 12。くり抜いたモザイクの形・注視の白い線） ----

// 四角の並びの端の座標で切った格子。xs・ys は昇順の端、cell(i, j) は列 i・行 j の四角
function gridOf(rects, bound = null) {
  const keep = (v, lo, hi) => (bound ? v > lo && v < hi : true);
  const xs = [...new Set([
    ...(bound ? [bound.x, bound.x + bound.w] : []),
    ...rects.flatMap((r) => [r.x, r.x + r.w]).filter((v) => keep(v, bound?.x, bound && bound.x + bound.w)),
  ])].sort((a, b) => a - b);
  const ys = [...new Set([
    ...(bound ? [bound.y, bound.y + bound.h] : []),
    ...rects.flatMap((r) => [r.y, r.y + r.h]).filter((v) => keep(v, bound?.y, bound && bound.y + bound.h)),
  ])].sort((a, b) => a - b);
  const nx = Math.max(0, xs.length - 1), ny = Math.max(0, ys.length - 1);
  // 格子の 1 つが四角のどれかに入るか（格子の中心で見る。格子は四角の端で切ってあるので、中心が入れば全体が入る）
  const inside = (i, j) => {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    return rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h);
  };
  const cell = (i, j) => ({ x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] });
  return { xs, ys, nx, ny, inside, cell };
}

// 格子の印（on[j][i]）の立った所を、行ごとの続きにまとめ、上下で同じ幅の続きをつないだ、互いに重ならない四角にする
function cellsToRects(g, on) {
  const out = [];
  let open = new Map();   // 'i0,i1' → 伸ばしている四角
  for (let j = 0; j < g.ny; j++) {
    const next = new Map();
    for (let i = 0; i < g.nx;) {
      if (!on[j][i]) { i++; continue; }
      let e = i + 1;
      while (e < g.nx && on[j][e]) e++;
      const key = `${i},${e}`;
      const r = open.get(key);
      if (r) { r.h = g.ys[j + 1] - r.y; next.set(key, r); open.delete(key); } else {
        const nr = { x: g.xs[i], y: g.ys[j], w: g.xs[e] - g.xs[i], h: g.ys[j + 1] - g.ys[j] };
        out.push(nr);
        next.set(key, nr);
      }
      i = e;
    }
    open = next;
  }
  return out;
}

// 四角の並びの和を、互いに重ならない四角に分けたもの（注視で選んだモザイクの外側を暗くするのに使う）
export function unionCells(rects) {
  const g = gridOf(rects.filter((r) => r.w > 0 && r.h > 0));
  const on = Array.from({ length: g.ny }, (_, j) => Array.from({ length: g.nx }, (_, i) => g.inside(i, j)));
  return cellsToRects(g, on);
}

// 四角の並びの和の輪郭（線分 { x0, y0, x1, y1 } の並び。凹み・「回」の形の内側の線も含む。同じ向きに続く線分はつなぐ）
export function unionOutline(rects) {
  const g = gridOf(rects.filter((r) => r.w > 0 && r.h > 0));
  const on = (i, j) => i >= 0 && j >= 0 && i < g.nx && j < g.ny && g.inside(i, j);
  const segs = [];
  for (let j = 0; j <= g.ny; j++) {
    for (let i = 0; i < g.nx;) {
      if (on(i, j - 1) === on(i, j)) { i++; continue; }
      let e = i + 1;
      while (e < g.nx && on(e, j - 1) !== on(e, j)) e++;
      segs.push({ x0: g.xs[i], y0: g.ys[j], x1: g.xs[e], y1: g.ys[j] });
      i = e;
    }
  }
  for (let i = 0; i <= g.nx; i++) {
    for (let j = 0; j < g.ny;) {
      if (on(i - 1, j) === on(i, j)) { j++; continue; }
      let e = j + 1;
      while (e < g.ny && on(i - 1, e) !== on(i, e)) e++;
      segs.push({ x0: g.xs[i], y0: g.ys[j], x1: g.xs[i], y1: g.ys[e] });
      j = e;
    }
  }
  return segs;
}

// rect から shapes（四角の並び）を除いた所の、極大の四角（除いた所に収まり、上下左右のどちらにも広げられない四角）の
// 並びと、除いた所を格子に分けたもの（free: 互いに重ならない四角の並びを返す関数 cellsOf(印)・格子）。
// 極大の四角どうしは重なることがある（くり抜いたかけらは同じぼかした絵から貼るので、重なっても見た目は変わらない）。
// 戻り値 { maximal: [{ rect, cells: [[i, j]...] }], free: [[i, j]...], grid }
export function freeRects(rect, shapes) {
  const g = gridOf(shapes.filter((s) => s.w > 0 && s.h > 0), rect);
  const free = Array.from({ length: g.ny }, (_, j) => Array.from({ length: g.nx }, (_, i) => !g.inside(i, j)));
  // 和の表（free の数）で、格子の四角 [i0, i1) × [j0, j1) がすべて空いているかを調べる
  const S = Array.from({ length: g.ny + 1 }, () => new Array(g.nx + 1).fill(0));
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) S[j + 1][i + 1] = S[j][i + 1] + S[j + 1][i] - S[j][i] + (free[j][i] ? 1 : 0);
  const all = (i0, i1, j0, j1) => i0 >= 0 && j0 >= 0 && i1 <= g.nx && j1 <= g.ny && i1 > i0 && j1 > j0 &&
    S[j1][i1] - S[j0][i1] - S[j1][i0] + S[j0][i0] === (i1 - i0) * (j1 - j0);
  const maximal = [];
  for (let j0 = 0; j0 < g.ny; j0++) {
    for (let j1 = j0 + 1; j1 <= g.ny; j1++) {
      for (let i0 = 0; i0 < g.nx; i0++) {
        for (let i1 = i0 + 1; i1 <= g.nx; i1++) {
          if (!all(i0, i1, j0, j1)) break;
          if (all(i0 - 1, i1, j0, j1) || all(i0, i1 + 1, j0, j1) || all(i0, i1, j0 - 1, j1) || all(i0, i1, j0, j1 + 1)) continue;
          const cells = [];
          for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) cells.push([i, j]);
          maximal.push({ rect: { x: g.xs[i0], y: g.ys[j0], w: g.xs[i1] - g.xs[i0], h: g.ys[j1] - g.ys[j0] }, cells });
        }
      }
    }
  }
  const freeCells = [];
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (free[j][i]) freeCells.push([i, j]);
  return {
    maximal,
    free: freeCells,
    // 格子の印の並びを、互いに重ならない四角にする
    cellsOf: (list) => {
      const on = Array.from({ length: g.ny }, () => new Array(g.nx).fill(false));
      for (const [i, j] of list) on[j][i] = true;
      return cellsToRects(g, on);
    },
  };
}

// くり抜いた残りのかけらのうち、元の四角の面積のこの割合未満のものは作らない（試算で、幅 12% で捨てる案は顔が 1 つ漏れた）
export const MIN_PIECE = 0.08;
// くり抜いた残りのかけらの合計（重なりは 1 回）が元の四角の面積のこの割合未満の自動のモザイクは、そのモザイクごと作らない
// （2026-12-09、利用者と合意。子と子の間の細いかけらだけのモザイクは見えにくく、直しにくいため。faces.js の facePlan）
export const MIN_REMAIN = 0.2;

// 四角の並びの和の面積（重なりは 1 回だけ数える）
export function unionArea(rects) {
  return unionCells(rects).reduce((t, r) => t + area(r), 0);
}

// rect から shapes を引いた残りを長方形に分ける（faces.js のくり抜き。動かしたモザイクの判定（editor.js の moveKind）も
// 同じものを使うので、ここに置く）。かけらは残りの中の極大の四角（重なることがある。freeRects）で、rect の面積の
// MIN_PIECE 未満のものは作らない。どのかけらにも入らない残りは dropped（互いに重ならない四角）。
// shapes が rect に重ならなければ { pieces: [rect], dropped: [], cut: false }
export function cutRect(rect, shapes) {
  const over = shapes.filter((s) => rectsOverlap(s, rect));
  if (!over.length) return { pieces: [rect], dropped: [], cut: false };
  const f = freeRects(rect, over);
  const min = MIN_PIECE * area(rect);
  const kept = f.maximal.filter((m) => area(m.rect) >= min);
  const covered = new Set(kept.flatMap((m) => m.cells.map(([i, j]) => `${i},${j}`)));
  const dropped = f.cellsOf(f.free.filter(([i, j]) => !covered.has(`${i},${j}`)));
  return { pieces: kept.map((m) => m.rect), dropped, cut: true };
}

// 人物枠の頭の位置: 上端から高さの HEAD_Y、幅の中央
export const HEAD_Y = 0.1;
export function headPoint(r) {
  return { x: r.x + r.w / 2, y: r.y + r.h * HEAD_Y };
}

// 人物枠の顔付近: 上端から高さの FACE_ZONE.h、幅は左右を FACE_ZONE.x ずつ除いた中央の FACE_ZONE.w。
// 「枠の上から 35% が頭・顔の付近」という同じ意味の値は、ここを使う（people.js の安全網の高さ GUARD.band、
// 評価の正解の状態 truthState）。顔の検出の「顔が属する人」（faces.js の FACE_HEAD.y1）は試作3 で決めた別の値で、
// たまたま同じ 0.35（変えるときは別に決める）。候補のタップの脚の高さ（candidates.js の TAP_MAX_REL_Y 0.65）も別物
export const FACE_ZONE = { x: 0.1, w: 0.8, h: 0.35 };
export function faceRect(r) {
  return { x: r.x + r.w * FACE_ZONE.x, y: r.y, w: r.w * FACE_ZONE.w, h: r.h * FACE_ZONE.h };
}

// 保存前の確認に並べる顔のアップの範囲: 顔付近を中心にした正方形（写真の w × h の中に収める）。
// 切り抜き（render.js の cropFace）と、並べる人を選ぶ判定（editor.js の distinctKept）で同じ範囲を使う
export function faceSquare(r, w = Infinity, h = Infinity) {
  const f = clampRect(faceRect(r), w, h);
  const c = centerOf(f);
  return squareAround(c.x, c.y, Math.max(f.w, f.h), w, h, 1);
}
