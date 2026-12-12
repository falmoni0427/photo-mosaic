// 写真の読み込み・表示用の描画・書き出し（canvas）。
// 座標はすべて「写真 canvas」（loadPhoto が返す canvas。16,000,000 画素以下に縮小済み）の画素。
import { fitPixels, fitWithin, unionCells, unionOutline } from './geometry.js';
import { composeBlur } from './compose.js';
import { createBlurCache } from './blur.js';
import { toScreen } from './viewport.js';
import { areaControls, EDGE_LEN } from './areas.js';
import { withTimeout } from './timing.js';

// 選んだぼかしの四角の見た目（Task 9 fix round 2）: 枠の線の太さ・大きさ変更の印の太さ・外側の影
const SELECT_LINE = 1.75;
const MARK_WIDTH = 3;
const SELECT_SHADOW = 'rgba(0, 0, 0, 0.85)';
// 注視（Task 10）で、選んだモザイクの外側を暗くする色（デザイン案 EditorSelected の値）
const FOCUS_DIM = 'rgba(11, 14, 19, 0.5)';

export const MAX_CANVAS_PIXELS = 16_000_000;
// 表示用の縮小画像の長辺。ぼかしの最小の強さは画像の幅で決まるので、小さすぎると保存より強くぼけて見える。
// サンプル（1477px 幅）と同じくらいにそろえる
export const PREVIEW_MAX_SIDE = 1600;
export const JPEG_QUALITY = 0.92;
const PHOTO_TIMEOUT_MS = 30_000;

export const COLORS = {
  hide: '#FF8A65', keep: '#6BE3B0', accent: '#8FA8FF', ink: '#0B0E13', bg: '#070A0E',
};

// OffscreenCanvas の 2D は iOS 16.4 未満にないので使わない（detector.js・ui/session.js もこれを使う）
export function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// iOS Safari は canvas の合計面積に上限があるので、使い終わったら大きさを 0 にして手放す
export function releaseCanvas(c) {
  if (c) c.width = c.height = 0;
}

async function decode(file, signal) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
  } catch {
    if (signal.aborted) throw signal.reason;
    // createImageBitmap が使えない・読めない形式のときは <img> で読む（EXIF の向きはブラウザが反映する）
    const url = URL.createObjectURL(file);
    const img = new Image();
    const cancel = () => {
      img.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
    signal.addEventListener('abort', cancel, { once: true });
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

// JPEG の向きを直した後の幅・高さ（先頭の SOF と EXIF の Orientation から。画素は読まない）。JPEG でない・読めなければ null
export async function jpegSize(file) {
  const v = new DataView(await file.slice(0, 1 << 20).arrayBuffer());
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let p = 2, orient = 1;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return null;
    const m = v.getUint8(p + 1);
    if (m === 0xff) { p++; continue; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { p += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null;   // 画素のデータより前に SOF が無い
    const len = v.getUint16(p + 2);
    if (m === 0xe1 && orient === 1) orient = exifOrientation(v, p + 4, len - 2) ?? 1;
    // SOF0〜15（DHT 0xC4・JPG 0xC8・DAC 0xCC を除く）: 高さ・幅
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (p + 9 > v.byteLength) return null;
      const h = v.getUint16(p + 5), w = v.getUint16(p + 7);
      if (!w || !h) return null;
      return orient >= 5 && orient <= 8 ? { w: h, h: w } : { w, h };
    }
    p += 2 + len;
  }
  return null;
}

// APP1 の Exif の IFD0 の Orientation（0x0112）。無ければ null
function exifOrientation(v, start, len) {
  if (len < 14 || start + 14 > v.byteLength) return null;
  if (v.getUint32(start) !== 0x45786966 || v.getUint16(start + 4) !== 0) return null;   // "Exif\0\0"
  const t = start + 6;
  const le = v.getUint16(t) === 0x4949;
  const ifd = t + v.getUint32(t + 4, le);
  if (ifd + 2 > v.byteLength) return null;
  const n = v.getUint16(ifd, le);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > v.byteLength) return null;
    if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le);
  }
  return null;
}

// 面積の上限を超える JPEG（48MP など）は、原寸で読まずに縮めながら読む（原寸の約 195MB を作らない。最終レビュー M6）。
// 寸法を先に読み、createImageBitmap の resizeWidth・resizeHeight で上限の大きさ（loadPhoto と同じ fitPixels）にする。
// 縮める読み方が使えない・頼んだ大きさにならない（向きの扱いの違いなど）ときは null（今までの読み方にする）。
// 縮める指定が効かずに原寸で返ってきたときは、その原寸の絵をそのまま使う（同じ写真を 2 回読まない）
async function decodeReduced(file, signal) {
  if (typeof createImageBitmap !== 'function') return null;
  const size = await jpegSize(file).catch(() => null);
  if (signal.aborted) throw signal.reason;
  if (!size) return null;
  const fit = fitPixels(size.w, size.h, MAX_CANVAS_PIXELS);
  if (fit.scale === 1) return null;
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: fit.w, resizeHeight: fit.h, resizeQuality: 'high' });
  } catch {
    return null;
  }
  if ((bmp.width === fit.w && bmp.height === fit.h) || (bmp.width === size.w && bmp.height === size.h)) {
    return { src: bmp, w: size.w, h: size.h, done: () => bmp.close() };
  }
  bmp.close();
  return null;
}

// 写真を読み込み、向きを直し、面積の上限を超えるなら縮小した canvas を返す。scale = canvas ÷ 元の画素
export function loadPhoto(file) {
  return withTimeout(async (signal) => {
    const reduced = await decodeReduced(file, signal);
    if (signal.aborted) {
      reduced?.done();
      throw signal.reason;
    }
    const d = reduced ?? await decode(file, signal);
    try {
      // 時間切れの後で読み込みが終わっても、canvas は作らずにデコードした画像を手放す。
      if (signal.aborted) throw signal.reason;
      const fit = fitPixels(d.w, d.h, MAX_CANVAS_PIXELS);
      const canvas = newCanvas(fit.w, fit.h);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(d.src, 0, 0, fit.w, fit.h);
      return { canvas, scale: fit.scale };
    } finally {
      d.done();
    }
  }, PHOTO_TIMEOUT_MS, '写真の読み込み');
}

// 表示用の縮小（長辺 PREVIEW_MAX_SIDE、imageSmoothingQuality 'high'）の canvas と画素。k = 縮小 ÷ 写真 canvas。
// 表示・顔のアップの塗りと、設定画面でタップした子の目印（ui/setup.js の makePick）はこの画素を使う
function previewCanvasOf(photoCanvas) {
  const fit = fitWithin(photoCanvas.width, photoCanvas.height, PREVIEW_MAX_SIDE);
  const canvas = newCanvas(fit.w, fit.h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photoCanvas, 0, 0, fit.w, fit.h);
  return { canvas, img: ctx.getImageData(0, 0, fit.w, fit.h), k: fit.scale };
}

// 表示用の縮小の画素と k だけ（canvas は手放す）。評価（dev/eval.js）が、設定画面と同じ画素から目印を取るのに使う
export function previewImageOf(photoCanvas) {
  const { canvas, img, k } = previewCanvasOf(photoCanvas);
  releaseCanvas(canvas);
  return { img, k };
}

// 表示用の縮小画像。ぼかした結果（out）は状態（regions）かモザイクの計画が変わったときだけ作り直す（key がその鍵）。
// cache: 範囲ごとのぼかした絵（blur.js の createBlurCache。この縮小画像だけに使う）
export function makePreview(photoCanvas) {
  const { canvas: base, img, k } = previewCanvasOf(photoCanvas);
  return {
    base,
    out: newCanvas(base.width, base.height),
    imageData: img,
    k,
    iw: photoCanvas.width,
    ih: photoCanvas.height,
    key: null,
    cache: createBlurCache(),
    // 後から追いつく描画（ui/editor.js）が結果を書く配列。その計算だけが使い回す（その場で作る blurNow は使わない。
    // 途中まで書いた計算と混ざらないように）
    buf: new Uint8ClampedArray(img.data.length),
  };
}

export function releasePreview(p) {
  if (!p) return;
  releaseCanvas(p.base);
  releaseCanvas(p.out);
  p.imageData = null;
  p.buf = null;
  p.cache?.clear();
}

// 表示のぼかした絵の鍵: モザイクの計画（faces.js の facePlan。状態とチームの色が同じ間は同じもの）か、無ければ regions
export const blurKey = (state, plan) => plan ?? state.regions;

// 作ったぼかした画素を表示用の out に入れる
export function putBlur(p, key, img) {
  p.out.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  p.key = key;
}

// いまの状態のぼかした絵を、その場で作る（まだなら）。plan: モザイクの計画（元の写真の座標）。あれば、ぼかす範囲
// （くり抜いたかけら・顔を隠す範囲を含む）を縮尺 k で使う（保存と同じ計画）。無ければ状態の範囲だけ。
// 編集画面の操作の後は、ui/editor.js が後から追いつく形で作る（この関数は写真を開いた直後・候補画面・保存の前）
export function blurNow(p, state, plan = null) {
  const key = blurKey(state, plan);
  if (p.key === key) return p.out;
  putBlur(p, key, composeBlur(p.imageData, state, plan, p.k, p.cache));
  return p.out;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function screenRect(view, r) {
  const a = toScreen(view, r.x, r.y);
  return { x: a.x, y: a.y, w: r.w * view.s, h: r.h * view.s };
}

function drawPhoto(ctx, src, view, iw, ih, dpr, cssW, cssH) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, view.tx, view.ty, iw * view.s, ih * view.s);
}

// 写真の表示（編集画面・候補の画面）。写真は仕上がりのまま見せ、人や範囲の枠は描かない（Task 9。写真に見えている
// ぼかしが、そのまま保存されるものと同じ）。枠を描くのは、選んでいるぼかしの四角 1 つと、なぞっている囲みだけ。
// opts: { view, dpr, cssW, cssH, plan, lazy, original, selected, shape, focus, drag: { rect, color, fill } }
//   plan: モザイクの計画（faces.js の facePlan）。無ければ状態の範囲をそのままぼかす
//   lazy: ぼかした絵を作らずに、いまある絵（preview.out）を描く（編集画面。絵は ui/editor.js が後から追いつかせる）
//   original: ぼかしの無い元の写真を描く（［元の写真］を押している間）
//   selected: 選んでいるモザイクの外枠（写真の座標。動かしている間は動かした形）。大きさ変更の印はここに出す
//   shape: 選んでいるモザイクが実際にぼける形（写真の座標の四角の配列。Task 12。くり抜いた凹み・「回」の形）。白い線はこの
//     形の輪郭に沿わせる。無ければ selected の四角
//   focus: 注視（Task 10）。元の写真に、仕上がりの絵（preview.out）を clip（無ければ shape）の中だけ重ね、その外側を
//     FOCUS_DIM で少し暗くする。表示だけで、保存の計画は変えない（clip の中は仕上がりそのもの。ほかのモザイクが重なって
//     いる所はそのぶんもぼけて見える）
//   focusBlur: false なら、注視でも仕上がりの絵を重ねず、形の外を暗くするだけ（枠の中は元の写真。動かしている・
//     大きさを変えている間。2026-12-09）
//   blurAlpha: 注視で仕上がりの絵を重ねる濃さ 0〜1（既定 1。離した後に現れるとき。元の写真の上に重ねる）
export function renderPreview(ctx, preview, state, opts) {
  const { view, dpr, cssW, cssH } = opts;
  const focus = !opts.original && opts.focus && opts.selected;
  const shape = opts.selected ? (opts.shape?.length ? opts.shape : [opts.selected]) : null;
  const src = opts.original || focus ? preview.base : opts.lazy ? preview.out : blurNow(preview, state, opts.plan ?? null);
  drawPhoto(ctx, src, view, preview.iw, preview.ih, dpr, cssW, cssH);
  if (focus) {
    const cells = unionCells(opts.clip?.length ? opts.clip : shape).map((r) => screenRect(view, r));
    const alpha = opts.blurAlpha ?? 1;
    if (opts.focusBlur !== false && alpha > 0) {
      const out = opts.lazy ? preview.out : blurNow(preview, state, opts.plan ?? null);
      ctx.save();
      ctx.beginPath();
      for (const s of cells) ctx.rect(s.x, s.y, s.w, s.h);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.drawImage(out, view.tx, view.ty, preview.iw * view.s, preview.ih * view.s);
      ctx.restore();
    }
    // 形の外側だけ暗くする（形を互いに重ならない四角に分けて、偶奇の規則で抜く）
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, cssW, cssH);
    for (const s of cells) ctx.rect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = FOCUS_DIM;
    ctx.fill('evenodd');
    ctx.restore();
  }
  // 選んでいるモザイク 1 つだけ。実際にぼける形の輪郭と、外枠の大きさ変更の印（四隅の L 字・辺の中央の印）を白でそろえ、
  // 外側に細い黒い影（明るい床・白線の上でも見えるように。Task 9 fix round 2。印の形は js/areas.js の areaControls と同じ）
  if (opts.selected) {
    const s = screenRect(view, opts.selected);
    const c = areaControls(s);
    ctx.save();
    ctx.setLineDash([]);
    ctx.shadowColor = SELECT_SHADOW;
    ctx.shadowBlur = 2 * dpr;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = SELECT_LINE;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (const g of unionOutline(shape)) {
      const a = toScreen(view, g.x0, g.y0), b = toScreen(view, g.x1, g.y1);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.lineWidth = MARK_WIDTH;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (const k of c.corners) {
      const sx = k.name.includes('e') ? -1 : 1, sy = k.name.includes('s') ? -1 : 1;   // 腕を四角の内側へ
      ctx.moveTo(k.x, k.y + sy * k.armY);
      ctx.lineTo(k.x, k.y);
      ctx.lineTo(k.x + sx * k.armX, k.y);
    }
    for (const k of c.edges) {
      const half = EDGE_LEN / 2;
      if (k.name === 'n' || k.name === 's') { ctx.moveTo(k.x - half, k.y); ctx.lineTo(k.x + half, k.y); } else { ctx.moveTo(k.x, k.y - half); ctx.lineTo(k.x, k.y + half); }
    }
    ctx.stroke();
    ctx.restore();
  }
  // なぞって囲んでいる範囲（強調色の破線。docs/design/EditorRange.dc.html）
  if (opts.drag) {
    const s = screenRect(view, opts.drag.rect);
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 5]);
    ctx.strokeStyle = opts.drag.color;
    ctx.fillStyle = opts.drag.fill ?? 'rgba(255, 255, 255, 0.08)';
    roundRectPath(ctx, s.x, s.y, s.w, s.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// 「モザイクをかけない人を選ぶ画面」（Task 11b）。元の写真に、残す人（lit）の四角の外側だけを注視の画面と同じ暗さ
// （FOCUS_DIM）で暗くする。枠・点線・印は描かない。残す人がいなければ写真だけ。
// opts: { view, dpr, cssW, cssH, lit: Set<id> }
export function renderSetup(ctx, preview, state, opts) {
  const { view, dpr, cssW, cssH } = opts;
  drawPhoto(ctx, preview.base, view, preview.iw, preview.ih, dpr, cssW, cssH);
  const rects = state.regions.filter((r) => r.kind === 'person' && opts.lit.has(r.id)).map((r) => r.rect);
  if (!rects.length) return;
  const cells = unionCells(rects).map((r) => screenRect(view, r));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, cssW, cssH);
  for (const s of cells) ctx.rect(s.x, s.y, s.w, s.h);
  ctx.fillStyle = FOCUS_DIM;
  ctx.fill('evenodd');
  ctx.restore();
}

function toBlob(canvas, type, quality) {
  return new Promise((ok, ng) => canvas.toBlob((b) => (b ? ok(b) : ng(new Error('toBlob に失敗しました'))), type, quality));
}

// 元の解像度（上限超えのときは縮小後）でぼかして JPEG にする。位置情報などの EXIF は付かない。
// plan: モザイクの計画（表示と同じもの。縮尺 1 で使う）。無ければ状態の範囲をそのままぼかす
export async function renderOutput(photoCanvas, state, plan = null) {
  const w = photoCanvas.width, h = photoCanvas.height;
  let img = photoCanvas.getContext('2d').getImageData(0, 0, w, h);
  let out = composeBlur(img, state, plan, 1);
  img = null;
  const c = newCanvas(w, h);
  try {
    c.getContext('2d').putImageData(new ImageData(out.data, w, h), 0, 0);
    out = null;
    return await toBlob(c, 'image/jpeg', JPEG_QUALITY);
  } finally {
    releaseCanvas(c);
  }
}
