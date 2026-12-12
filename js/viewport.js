// 写真の表示位置と拡大率（view = { s, tx, ty }: 画面 = 写真 × s + t）、タップの当たり判定。DOM に依存しない。
import { smallestIndex, boxOf, boxesOverlap } from './geometry.js';

export const MAX_ZOOM = 8;            // 全体表示に対する拡大の上限
export const CROWD_ZOOM_LEVEL = 2.5;  // これ未満の拡大で小さい枠の密集をタップしたら、切り替えずに拡大する
export const CROWD_TARGET_LEVEL = 3;  // 密集をタップしたときの拡大先

export function fitView(iw, ih, vw, vh) {
  const s = Math.min(vw / iw, vh / ih);
  return { s, tx: (vw - iw * s) / 2, ty: (vh - ih * s) / 2 };
}

export function toImage(v, px, py) {
  return { x: (px - v.tx) / v.s, y: (py - v.ty) / v.s };
}

export function toScreen(v, x, y) {
  return { x: x * v.s + v.tx, y: y * v.s + v.ty };
}

// 画面（vw × vh の CSS ピクセル）に見えている写真の範囲（写真の座標。写真の外は含めない）。拡大中はその見えている所
export function visibleRect(v, vw, vh, iw, ih) {
  const a = toImage(v, 0, 0), b = toImage(v, vw, vh);
  const x0 = Math.max(0, a.x), y0 = Math.max(0, a.y);
  const x1 = Math.min(iw, b.x), y1 = Math.min(ih, b.y);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

export function zoomLevel(v, fit) {
  return v.s / fit.s;
}

// 写真が画面より小さい向きは中央に、大きい向きは写真の外が見えないように寄せる
function clampAxis(t, size, view) {
  if (size <= view) return (view - size) / 2;
  return Math.min(0, Math.max(view - size, t));
}

export function clampView(v, iw, ih, vw, vh, maxZoom = MAX_ZOOM) {
  const fit = fitView(iw, ih, vw, vh);
  const s = Math.min(fit.s * maxZoom, Math.max(fit.s, v.s));
  // 拡大率を丸めたときは、画面の中央を基準に位置を合わせ直す
  const k = s / v.s;
  const tx = vw / 2 - (vw / 2 - v.tx) * k;
  const ty = vh / 2 - (vh / 2 - v.ty) * k;
  return { s, tx: clampAxis(tx, iw * s, vw), ty: clampAxis(ty, ih * s, vh) };
}

// 注視で選んだモザイクの外枠が、画面でこの割合（写真の面の幅に対する）より狭ければ、ここまで拡大する（2026-12-09）
export const FOCUS_MIN_WIDTH = 1 / 4;

// 注視の自動の拡大: 外枠 rect（写真の座標）の画面の幅が写真の面（vw × vh）の幅の FOCUS_MIN_WIDTH より狭ければ、約
// FOCUS_MIN_WIDTH になる倍率で、外枠の中心が面の真ん中に来る表示（写真の外が見えないように寄せ、拡大の上限は maxZoom）。
// 十分に広ければ null（拡大しない。縮小もしない）
export function focusZoom(v, rect, iw, ih, vw, vh, maxZoom = MAX_ZOOM) {
  if (!(rect.w > 0) || rect.w * v.s >= vw * FOCUS_MIN_WIDTH) return null;
  const s = (vw * FOCUS_MIN_WIDTH) / rect.w;
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  return clampView({ s, tx: vw / 2 - cx * s, ty: vh / 2 - cy * s }, iw, ih, vw, vh, maxZoom);
}

// 注視で ◀▶ で移った先の外枠が、今の拡大のままでは画面に収まらないとき（面の FOCUS_FIT より幅か高さがはみ出す）、
// 収まる倍率まで縮めて外枠の中心を面の真ん中へ（四隅の印が画面に出るように。最終レビュー M3）。全体表示より小さくはしない
// （clampView）。収まっている・これ以上縮められないなら null
export const FOCUS_FIT = 0.9;
export function focusFit(v, rect, iw, ih, vw, vh, maxZoom = MAX_ZOOM) {
  if (!(rect.w > 0 && rect.h > 0)) return null;
  if (rect.w * v.s <= vw * FOCUS_FIT && rect.h * v.s <= vh * FOCUS_FIT) return null;
  const s = Math.min((vw * FOCUS_FIT) / rect.w, (vh * FOCUS_FIT) / rect.h);
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  const out = clampView({ s, tx: vw / 2 - cx * s, ty: vh / 2 - cy * s }, iw, ih, vw, vh, maxZoom);
  return out.s < v.s ? out : null;
}

export function zoomAt(v, factor, cx, cy) {
  return { s: v.s * factor, tx: cx - (cx - v.tx) * factor, ty: cy - (cy - v.ty) * factor };
}

export function panBy(v, dx, dy) {
  return { s: v.s, tx: v.tx + dx, ty: v.ty + dy };
}

// 2 本指: 開始時の中点の下にあった写真の点が、いまの中点に付いてくる
export function pinchView(start, m0, d0, m1, d1) {
  const factor = d0 > 0 ? d1 / d0 : 1;
  const p = toImage(start, m0.x, m0.y);
  const s = start.s * factor;
  return { s, tx: m1.x - p.x * s, ty: m1.y - p.y * s };
}

// 点を含む枠のうち最も小さいもの（ぼかさない範囲は選ばない）。filter で対象を絞れる
export function smallestAt(regions, x, y, filter = () => true) {
  const i = smallestIndex(regions, x, y, (r) => r.kind !== 'keep' && filter(r));
  return i < 0 ? null : regions[i];
}

// 枠が、点 (x, y) の周りの一辺 2r の正方形に接するか重なるか（指の範囲）
function intersectsSquare(rect, x, y, r) {
  return boxesOverlap(boxOf(rect), { x0: x - r, y0: y - r, x1: x + r, y1: y + r }, { inclusive: true });
}

// タップしたときにすること。radius は指の大きさ（写真の座標）、level は全体表示に対する拡大率。
// 拡大していないときに、指の範囲に小さい人物の枠が 2 つ以上あれば、どの人を押したか分からないので拡大する。
// 切り替えの対象は人物だけ。囲んでぼかした範囲は対象にしない（タップ 1 回で範囲が黙って消え、
// 隠したはずの人が写ったまま保存されるのを防ぐ。範囲を消すのは「囲んでぼかす」でのタップか取り消しで行う）
export function tapDecision(regions, pt, { radius, level }) {
  const hit = smallestAt(regions, pt.x, pt.y, (r) => r.kind === 'person');
  if (level < CROWD_ZOOM_LEVEL && (!hit || hit.small)) {
    const near = regions.filter((r) => r.kind === 'person' && r.small && intersectsSquare(r.rect, pt.x, pt.y, radius));
    if (near.length >= 2) return { action: 'zoom' };
  }
  return hit ? { action: 'toggle', id: hit.id } : { action: 'none' };
}
