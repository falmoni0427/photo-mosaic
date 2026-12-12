// 注視で動かす・大きさを変えるを離したときの、ぼかしの現れ方（表示だけ。計画・保存は変えない。2026-12-09）。
// ぼかした絵ができてからの経過時間 → ぼかしの濃さ（0 = 元の写真のまま、1 = 全部ぼけている）。ゆっくり終わる曲線（ease-out）
export const FADE_MS = 200;

export function fadeAlpha(elapsedMs, ms = FADE_MS) {
  if (!(elapsedMs > 0)) return 0;
  if (elapsedMs >= ms) return 1;
  const t = elapsedMs / ms;
  return 1 - (1 - t) * (1 - t);
}

// 「動きを減らす」の設定のときは、現れ方をつけずにすぐぼかす
export function reducedMotion() {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
