// 写真を表示する面。大きさの追従、拡大縮小・移動（2 本指・ホイール・拡大中の 1 本指）、
// 画面と写真の座標の変換をまとめる。何を描くかは draw に任せる。
import { attachGestures } from '../gestures.js';
import { fitView, clampView, zoomAt, panBy, pinchView, toImage, toScreen, zoomLevel, visibleRect, focusZoom, focusFit } from '../viewport.js';
import { rectFromPoints, clampRect } from '../geometry.js';

const ZOOMED_LEVEL = 1.6;   // これ以上拡大していたら「拡大中」（小さい人物の枠も普通の太さで描く）

// handlers: { draw(ctx, info), tap(imgPt, cssPt), slop(start): ドラッグになるまでの距離（CSS ピクセル。undefined なら
//   gestures.js の TAP_SLOP）, dragKind(start): 'pan' | 'edit' | 'none',
//   drag(start, now), dragEnd(start, end), dragCancel() }
//   'edit' のなぞりは、指の位置を { img: 写真の座標, css: 写真の面の CSS ピクセル } で drag・dragEnd に渡す
//   （囲む・範囲を動かす・大きさを変えるは編集画面が決める）。'none' は何もしない
export function createStage(container, handlers) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage-canvas';
  container.append(canvas);
  const ctx = canvas.getContext('2d');
  let iw = 0, ih = 0, cssW = 0, cssH = 0, dpr = 1;
  let view = null, fit = null, raf = 0;
  let panFrom = null, pinchFrom = null, dragKind = null;

  const clamp = (v) => clampView(v, iw, ih, cssW, cssH);
  const level = () => (view && fit ? zoomLevel(view, fit) : 1);

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!iw || !cssW || !cssH || !view) return;
      handlers.draw(ctx, { view, dpr, cssW, cssH, zoomed: level() >= ZOOMED_LEVEL, level: level() });
    });
  }

  function resize() {
    const r = container.getBoundingClientRect();
    if (r.width === cssW && r.height === cssH) return;
    const prevLevel = level();
    cssW = r.width;
    cssH = r.height;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    if (iw && cssW && cssH) {
      fit = fitView(iw, ih, cssW, cssH);
      view = prevLevel > 1 && view ? clamp({ ...view, s: fit.s * prevLevel }) : fit;
    }
    schedule();
  }
  new ResizeObserver(resize).observe(container);

  const img = (p) => toImage(view, p.x, p.y);
  const both = (p) => ({ img: img(p), css: p });

  attachGestures(canvas, {
    slop: (p) => (view ? handlers.slop?.(both(p)) : undefined),
    tap: (p) => view && handlers.tap?.(img(p), p),
    dragStart: (p0) => {
      dragKind = view ? (handlers.dragKind?.(both(p0)) ?? 'pan') : 'none';
      panFrom = view;
    },
    drag: (p0, p) => {
      if (!view) return;
      if (dragKind === 'edit') handlers.drag?.(both(p0), both(p));
      else if (dragKind === 'pan') { view = clamp(panBy(panFrom, p.x - p0.x, p.y - p0.y)); schedule(); }
    },
    dragEnd: (p0, p) => {
      if (view && dragKind === 'edit') handlers.dragEnd?.(both(p0), both(p));
      dragKind = null;
    },
    dragCancel: () => {
      if (dragKind === 'edit') handlers.dragCancel?.();
      dragKind = null;
    },
    pinchStart: () => { pinchFrom = view; },
    pinch: (m0, d0, m1, d1) => {
      if (!pinchFrom) return;
      view = clamp(pinchView(pinchFrom, m0, d0, m1, d1));
      schedule();
    },
    pinchEnd: () => { pinchFrom = null; },
    wheel: (f, p) => {
      if (!view) return;
      view = clamp(zoomAt(view, f, p.x, p.y));
      schedule();
    },
  });

  return {
    canvas,
    schedule,
    level,
    setImage(w, h) {
      iw = w;
      ih = h;
      resize();
      if (cssW && cssH) {
        fit = fitView(iw, ih, cssW, cssH);
        view = fit;
      }
      schedule();
    },
    // 指の大きさ（CSS ピクセル）を写真の座標に直す
    radius: (cssPx) => (view ? cssPx / view.s : cssPx),
    // 写真の座標の 2 点を囲む四角（写真の中に切り詰め）
    rectOf: (a, b) => clampRect(rectFromPoints(a, b), iw, ih),
    imageSize: () => ({ w: iw, h: ih }),
    // 写真の座標 → 写真の面の左上からの CSS ピクセル（写真の上に重ねるボタンの位置）。表示前は null
    toCss: (x, y) => (view ? toScreen(view, x, y) : null),
    size: () => ({ w: cssW, h: cssH }),
    // 見えている写真の範囲（写真の座標）。拡大中はその見えている所。表示前は null
    visibleRect: () => (view ? visibleRect(view, cssW, cssH, iw, ih) : null),
    // 写真の四角が見えている所の外にはみ出していたら、拡大率はそのままで、その四角が真ん中に来るように動かす
    // （注視の ◀▶ で、拡大中に見えていない所のモザイクに移ったとき）
    reveal(rect) {
      if (!view) return;
      const v = visibleRect(view, cssW, cssH, iw, ih);
      if (rect.x >= v.x && rect.y >= v.y && rect.x + rect.w <= v.x + v.w && rect.y + rect.h <= v.y + v.h) return;
      const c = toScreen(view, rect.x + rect.w / 2, rect.y + rect.h / 2);
      view = clamp(panBy(view, cssW / 2 - c.x, cssH / 2 - c.y));
      schedule();
    },
    // 注視で選んだモザイクを見せる（2026-12-09）: 外枠が写真の面の幅の 1/4 より狭ければ、約 1/4 になるまで拡大してその
    // 真ん中へ（viewport.js の focusZoom。上限は今のまま）。十分に広ければ、reveal が true のときだけ、今の拡大のままでは
    // 面に収まらない外枠は収まるまで縮めて真ん中へ（focusFit。◀▶ で小さいモザイクから大きいモザイクへ移ったとき。
    // 最終レビュー M3）、収まれば reveal と同じ（見えていなければ動かすだけ。タップで入ったときは見えているので動かさない）
    focus(rect, reveal = false) {
      if (!view) return;
      const v = focusZoom(view, rect, iw, ih, cssW, cssH) ?? (reveal ? focusFit(view, rect, iw, ih, cssW, cssH) : null);
      if (!v) { if (reveal) this.reveal(rect); return; }
      view = v;
      schedule();
    },
    // テスト・通し確認用: 写真の座標 → 画面（client）座標
    toClient(x, y) {
      const p = toScreen(view, x, y);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    },
  };
}
