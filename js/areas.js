// 選んでいるぼかしの四角の画面上の大きさ変更の印の形（Task 8b・Task 9 fix round 1・2。DOM に依存しない）。
// 四隅の L 字と辺の中央の印の置き場所・見た目の長さ・押せる範囲、移動と大きさの変更の計算。
// 画面の座標は写真の面の左上からの CSS ピクセル、範囲の座標は写真の画素。
//   - 写真の上に出すのは、選んだ四角の枠と大きさ変更の印だけ（白でそろえる。× は写真の上に出さない。fix round 2）
//   - 四隅の印は角にぴったりの L 字。腕は CORNER_ARM（10px）、短い辺では辺の 1/3 まで縮める
//   - 辺の中央の印（iPhone の切り取りと同じ）: 上下の辺は高さだけ、左右の辺は幅だけを変える。画面上でその辺が
//     EDGE_MIN（88px）以上のときだけ出す（小さい四角で印が重ならないように。拡大すれば出る）
//   - 印の押せる範囲は HIT × HIT（44pt）。外側へ広げ、四角の内側へは INSET（12px。小さい四角では辺の 1/4）まで。
//     四角の内側の残りは移動に使う。拡大・縮小しても画面上の大きさは変えない（CSS ピクセルで決める）

export const HIT = 44;              // 押せる範囲の一辺（CSS ピクセル）
export const INSET = 12;            // 印の押せる範囲が四角の内側へ入る最大
export const CORNER_ARM = 10;       // 四隅の L 字の腕の長さ
export const EDGE_MIN = 88;         // 辺の中央の印を出す辺の長さの下限
export const EDGE_LEN = 18;         // 辺の中央の印の長さ
const HALF = HIT / 2;
// 注視で選んだモザイク（印・形の中）から始めた指が、動かす・大きさを変えるになるまでに動く距離（CSS ピクセル）。
// 拡大していないときは EDIT_SLOP_FIT（印の近くのタップで指が少しずれても大きさを変えない。fix round 2）。拡大するほど
// 写真の上で同じ距離になるように短くし（拡大の倍率で割る）、EDIT_SLOP_MIN より短くはしない（ただのタップはタップのまま）。
// 2026-12-09: 拡大して少しだけ動かすと、指の動きが 12px 未満なのでタップとして捨てられ、白い枠もぼけた所も戻っていた
export const EDIT_SLOP_FIT = 12;
export const EDIT_SLOP_MIN = 4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 点 (cx, cy) の印の押せる範囲。sx・sy は外側の向き（−1・0・1。0 はその軸で中央に置く）、inX・inY は内側へ入る幅
function handleHit(cx, cy, sx, sy, inX, inY) {
  const x0 = sx > 0 ? cx - inX : sx < 0 ? cx + inX - HIT : cx - HALF;
  const y0 = sy > 0 ? cy - inY : sy < 0 ? cy + inY - HIT : cy - HALF;
  return { x0, y0, x1: x0 + HIT, y1: y0 + HIT };
}

// 四角の画面上の形 r（{ x, y, w, h }）の印の置き場所。
// 戻り値 { corners: [{ name, x, y, armX, armY, hit }], edges: [{ name, x, y, hit }] }（hit は押せる範囲 { x0, y0, x1, y1 }）。
// 角の name は 'nw'|'ne'|'se'|'sw'、辺の name は 'n'|'s'（高さだけ）・'e'|'w'（幅だけ）
export function areaControls(r) {
  const x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
  const inX = Math.min(INSET, r.w / 4), inY = Math.min(INSET, r.h / 4);
  const armX = Math.min(CORNER_ARM, r.w / 3), armY = Math.min(CORNER_ARM, r.h / 3);
  const corner = (name, x, y, sx, sy) => ({ name, x, y, armX, armY, hit: handleHit(x, y, sx, sy, inX, inY) });
  const corners = [corner('nw', x0, y0, -1, -1), corner('ne', x1, y0, 1, -1), corner('se', x1, y1, 1, 1), corner('sw', x0, y1, -1, 1)];
  const mx = x0 + r.w / 2, my = y0 + r.h / 2;
  const edges = [];
  if (r.w >= EDGE_MIN) {
    edges.push({ name: 'n', x: mx, y: y0, hit: handleHit(mx, y0, 0, -1, inX, inY) });
    edges.push({ name: 's', x: mx, y: y1, hit: handleHit(mx, y1, 0, 1, inX, inY) });
  }
  if (r.h >= EDGE_MIN) {
    edges.push({ name: 'e', x: x1, y: my, hit: handleHit(x1, my, 1, 0, inX, inY) });
    edges.push({ name: 'w', x: x0, y: my, hit: handleHit(x0, my, -1, 0, inX, inY) });
  }
  return { corners, edges };
}

const inHit = (h, p) => p.x >= h.x0 && p.x <= h.x1 && p.y >= h.y0 && p.y <= h.y1;

// なぞり始めの点 p が当たる印: 'nw'|'ne'|'se'|'sw'|'n'|'s'|'e'|'w'|null（2 つに当たるときは印の近いほう）
export function hitHandle(ctrl, p) {
  const c = [...ctrl.corners, ...(ctrl.edges ?? [])].filter((k) => inHit(k.hit, p))
    .sort((a, b) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - b.x, p.y - b.y))[0];
  return c ? c.name : null;
}

// 注視のタップが、選んだモザイクに当たるか（2026-12-09。当たらなければふだんの画面に戻る）。
// shape: 選んだモザイクの実際にぼける形（写真の座標の四角の配列）、ctrl: その印（areaControls。画面の外なら null）、
// img: タップした所（写真の座標）、css: 同じ所（画面の座標）、pad: 指の幅のぶん形の外側も当たりにする幅（写真の画素）。
// 印の押せる範囲か、形のどれかを pad だけ広げた中なら当たり。外にほかの（見えていない）モザイクがあっても関係しない
export function tapHitsSelection(shape, ctrl, img, css, pad = 0) {
  if (ctrl && hitHandle(ctrl, css)) return true;
  return shape.some((r) => img.x >= r.x - pad && img.x <= r.x + r.w + pad && img.y >= r.y - pad && img.y <= r.y + r.h + pad);
}

// 拡大の倍率 level（写真の面に合わせた大きさが 1）での、動かす・大きさを変えるになるまでの距離（CSS ピクセル）
export function editSlop(level) {
  return clamp(EDIT_SLOP_FIT / Math.max(1, level || 1), EDIT_SLOP_MIN, EDIT_SLOP_FIT);
}

// 範囲を (dx, dy)（写真の画素）だけ動かす。写真（W × H）の外には出さない（大きさはそのまま）
export function moveArea(rect, dx, dy, W, H) {
  return {
    x: clamp(rect.x + dx, 0, Math.max(0, W - rect.w)),
    y: clamp(rect.y + dy, 0, Math.max(0, H - rect.h)),
    w: rect.w,
    h: rect.h,
  };
}

// 印 handle（角 'nw'|'ne'|'se'|'sw' か辺 'n'|'s'|'e'|'w'）を (dx, dy) だけ動かした範囲。角は向かいの角を動かさない。
// 辺は、上下の辺なら高さだけ、左右の辺なら幅だけを変える。写真の中に収め、辺は min（写真の画素）より小さくしない
// （印を向かいの辺の先まで動かしても裏返さない）
export function resizeArea(rect, handle, dx, dy, W, H, min) {
  let x0 = rect.x, y0 = rect.y, x1 = rect.x + rect.w, y1 = rect.y + rect.h;
  if (handle.includes('w')) x0 = clamp(x0 + dx, 0, x1 - min);
  if (handle.includes('e')) x1 = clamp(x1 + dx, x0 + min, W);
  if (handle.includes('n')) y0 = clamp(y0 + dy, 0, y1 - min);
  if (handle.includes('s')) y1 = clamp(y1 + dy, y0 + min, H);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// 点 (x, y) が範囲の辺から d 以内か（辺の内側・外側の両方）
export function nearEdge(rect, x, y, d) {
  const inOuter = x >= rect.x - d && x <= rect.x + rect.w + d && y >= rect.y - d && y <= rect.y + rect.h + d;
  const inInner = x > rect.x + d && x < rect.x + rect.w - d && y > rect.y + d && y < rect.y + rect.h - d;
  return inOuter && !inInner;
}
