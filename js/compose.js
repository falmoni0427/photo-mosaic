// 保存・表示・評価で同じ「ぼかした画像」を作る（DOM に依存しない）。
// モザイクの計画（faces.js の facePlan。元の写真の座標。くり抜いたかけら・顔を隠す範囲を含む）があれば、その hide・keep を、
// 無ければ編集状態のぼかす範囲・ぼかさない範囲を、縮尺 k で使う。
// 保存（render.js の renderOutput。k = 1）・表示（render.js の blurNow と ui/editor.js の後から追いつく描画。k は表示用の
// 縮小）・評価の画像（dev/eval.js）がこの関数を通るので、どれも同じ範囲・同じ強さ・同じ優先の順（blur.js）になる
import { scaleRect } from './geometry.js';
import { hideRegionsSteps, prepareBands, runSteps } from './blur.js';
import { hideRects, keepRects } from './editor.js';

// 範囲を縮尺 k に。範囲のほかの項目（area・user など）はそのまま写し、形（x・y・w・h）と blurH（安全網・かけらのぼかしの
// 強さを決める高さ）、くり抜きの元の範囲（src）とくり抜く形（holes）を同じ倍率にする（8a レビュー M4。項目を足しても表示で
// 落ちないように。Task 12 で src・holes を足した）
export function scaleHide(r, k) {
  return {
    ...r,
    ...scaleRect(r, k),
    ...(r.blurH ? { blurH: r.blurH * k } : {}),
    ...(r.src ? { src: scaleRect(r.src, k) } : {}),
    ...(r.holes ? { holes: r.holes.map((h) => scaleRect(h, k)) } : {}),
  };
}

// 縮尺 k のぼかす範囲・ぼかさない範囲（縮尺 1（保存）は範囲をそのまま渡す。写し直しで値が変わらないように）
function inputsOf(state, plan, k) {
  const hide = plan ? plan.hide : hideRects(state);
  const keep = plan ? plan.keep : keepRects(state);
  return {
    hide: k === 1 ? hide : hide.map((r) => scaleHide(r, k)),
    keep: k === 1 ? keep : keep.map((r) => scaleRect(r, k)),
  };
}

// 少しずつ進める合成（ui/editor.js が、途中で状態が変わったら続きを捨てるのに使う）。最後に composeBlur と同じ結果を返す。
// into: 結果を書く配列（表示で使い回す。blur.js の hideRegionsSteps）
export function* composeBlurSteps(img, state, plan = null, k = 1, cache = null, into = null) {
  const { hide, keep } = inputsOf(state, plan, k);
  yield;
  return yield* hideRegionsSteps(img, hide, keep, cache, into);
}

// img: 写真を縮尺 k にした画素（{ data, width, height }）。戻り値はぼかした画素（img は変えない）。
// cache: blur.js の createBlurCache（同じ img にだけ使う）。範囲ごとのぼかした絵を覚えておき、切り替えを貼る・はがすだけに
// する。キャッシュがあってもなくても結果は 1 画素も変わらない
export function composeBlur(img, state, plan = null, k = 1, cache = null, into = null) {
  return runSteps(composeBlurSteps(img, state, plan, k, cache, into));
}

// 人の四角・安全網・囲んだ範囲・動かした範囲を、ぼかす・ぼかさないに関わらず、ぼかした絵だけ先に作る（写真を開いた後の
// 空いている時間に。タップでぼかすにしたときに、計算せずに貼れるように）。くり抜いたかけらは元の四角の絵を使うので、
// 元の四角の絵を作っておけば足りる
export function* prepareBlur(img, state, plan, k, cache) {
  const rects = state.regions.filter((r) => r.kind === 'person' || r.kind === 'guard' || r.kind === 'added' || r.kind === 'moved').map((r) => {
    if (r.kind === 'guard') return { ...r.rect, blurH: r.blurH };
    if (r.kind === 'added') return { ...r.rect, area: true };
    return r.rect;
  });
  const extra = plan ? plan.hide.filter((r) => r.area) : [];
  yield* prepareBands(img, [...rects, ...extra].map((r) => (k === 1 ? r : scaleHide(r, k))), cache);
}
