// 写真の上の指の操作を、タップ・1 本指のドラッグ・2 本指のピンチに分ける（Pointer Events）。
// 座標は要素の左上からの CSS ピクセル。2 本目の指が触れたら、1 本指のタップやドラッグは取り消す。

export const TAP_SLOP = 8;   // これ以上動いたらタップではなくドラッグ（h.slop が距離を返せば、その指はその距離）
const TAP_MAX_MS = 600;

// h.slop(p): 触れた所 p から始める 1 本指が、ドラッグになるまでに動く距離（CSS ピクセル）。無い・undefined なら TAP_SLOP
export function attachGestures(el, h) {
  const pts = new Map();
  let mode = 'idle';         // idle | pending | drag | pinch | done（ピンチの後、指が全部離れるまで何もしない）
  let start = null;
  let pinch0 = null;

  const local = (e) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const two = () => {
    const [a, b] = [...pts.values()];
    return { m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 1 && mode === 'idle') {
      mode = 'pending';
      const p = local(e);
      start = { p, t: performance.now(), slop: h.slop?.(p) ?? TAP_SLOP };
    } else if (pts.size === 2) {
      if (mode === 'drag') h.dragCancel?.();
      mode = 'pinch';
      pinch0 = two();
      h.pinchStart?.();
    }
  });

  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    if (mode === 'pending' && Math.hypot(p.x - start.p.x, p.y - start.p.y) > start.slop) {
      mode = 'drag';
      h.dragStart?.(start.p);
    }
    if (mode === 'drag') h.drag?.(start.p, p);
    else if (mode === 'pinch' && pts.size === 2) {
      const now = two();
      h.pinch?.(pinch0.m, pinch0.d, now.m, now.d);
    }
  });

  const end = (e, cancelled) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.delete(e.pointerId);
    if (mode === 'pending') {
      if (!cancelled && performance.now() - start.t < TAP_MAX_MS) h.tap?.(p);
      mode = 'idle';
    } else if (mode === 'drag') {
      if (cancelled) h.dragCancel?.();
      else h.dragEnd?.(start.p, p);
      mode = 'idle';
    } else if (mode === 'pinch') {
      h.pinchEnd?.();
      mode = pts.size === 0 ? 'idle' : 'done';
    } else if (mode === 'done' && pts.size === 0) {
      mode = 'idle';
    }
  };
  el.addEventListener('pointerup', (e) => end(e, false));
  el.addEventListener('pointercancel', (e) => end(e, true));
  el.addEventListener('lostpointercapture', (e) => end(e, true));

  // PC: ホイールで拡大縮小
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    h.wheel?.(Math.exp(-e.deltaY * 0.002), local(e));
  }, { passive: false });
  // iOS Safari のページ全体の拡大を止める（touch-action: none と合わせて）
  el.addEventListener('gesturestart', (e) => e.preventDefault());
  // 写真の面の上の指（1 本でも 2 本でも）でページをスクロールさせない（LINE などアプリの中のブラウザ。2026-12-10）。
  // touch-action: none の効くブラウザでは何も変わらない。Pointer Events は止めない
  el.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
}
