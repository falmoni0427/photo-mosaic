// 顔の検出と、モザイクの計画（Task 12。設計メモの「モザイクは「枠の中は必ずぼける」。自動のモザイクは手前の自チームの子を
// くり抜く」）。DOM に依存しない。
//
// 決まり: モザイクの線の内側は必ずぼける。外側はぼけない（Task 6e〜10 の「顔の楕円の中のぼかしを弱める守り」と、× の後に
// 本人の顔だけを見せる仕組みはなくした）。
//   くり抜き: 自動でつくったモザイク（ぼかす人・安全網・動かした自動のモザイク。利用者がぼかすにしたものは除く）が、
//     ぼかさない人（自チームの子・タップで残した人。× で消した人は除く）の四角に重なるとき、その人の形（keptShape: 上の
//     KEPT_SHAPE.headH は中央の headW の幅だけ、その下は四角の幅いっぱい）を引いた残りを長方形（cutRect）に分け、元の
//     四角の面積の MIN_PIECE 未満のかけらは作らない。ぼけの縁はぼかさない人の形の中に入れない（blur.js の holes）。
//     Task 12b（設計メモの「方針の変更」。利用者の決定）: くり抜きはいつも行う。自チームの子をぼかさないことを優先し、
//     深く重なった所も、本人の顔が見つからない子の頭の高さも切る。体の形は四角の下に KEPT_SHAPE.footH だけ伸ばす（足先）。
//     くり抜きで相手が見えたら、利用者が自分で囲んで隠す（知らせは出さない）。
//   穴の顔: 引いた所（ぼかさない人の形と、作らなかったかけら）にかかる検出顔のうち、ぼかさない人の頭の位置にある顔
//     （本人とみなす）以外に、顔を隠す範囲（orphanRect）を足す。そのモザイクのかけらとして扱う（消すと一緒に消える）。
//     2 割未満でモザイクごと作らなかった範囲の穴の顔は、編集画面では顔ごとのモザイク（× で kind 'faceoff' の印が付き、隠さない）。
//   四角なしの顔: どの人の四角の頭の位置にも無い、今見えている検出顔で、顔の下が自チームの色でないものは隠す（Task 6e の
//     まま。編集画面で別のモザイクとして選べ、× で消すと kind 'faceoff' の印が付き、その顔は隠さない）。
// 顔の検出が無い写真（faces が null。検出器が使えない・失敗した）でも、くり抜きはいつも行う（頭は頭の幅。Task 12c）。
// 穴の中の他人の顔を隠す処理（穴の顔）と四角なしの顔だけが無くなる。
// 表示と保存は同じ計画（facePlan）を縮尺だけ変えて使う（compose.js）。顔は編集状態に持たず、毎回 state.regions から求める。
import {
  clampRect, rectContains, centerOf, centerPx, squareAround, isDuplicate, DUPLICATE, area, rectsOverlap, MIN_PIECE, cutRect,
  MIN_REMAIN, unionArea,
} from './geometry.js';
import { hueHistogram, colorSignature, hueRange, markAmount, teamScore, MARK_LEVELS, VIVID } from './classify.js';
import { keepRects, guardHidden, userHide, hideEntry } from './editor.js';
import { hideAlphaAt, hideAlphaMap } from './blur.js';

// ---- 値（試作3 の最終の設定のまま固定。サンプル 6 枚に合わせ込み直さない） ----
// 顔の検出: 人の四角ごとに頭のあたり（上端から高さの headY、幅 sideW・高さの sideH・minSide の大きいほうの正方形）を
// scales の 2 段で切り出し、size に拡大して検出する。detectMin 以上で受け取り、minScore 以上を使う。
// minSide は作業用画像（検出と同じ大きさ）の画素。元の写真では ÷ workScale。
// 重複の統合（mergeFaces）の nmsIou・nmsContain は、候補の重なりの判定と同じ値（geometry.js の DUPLICATE）
export const FACE_FIND = {
  headY: 0.15, sideW: 1, sideH: 0.4, minSide: 48, size: 192, scales: [1, 0.6],
  detectMin: 0.3, suppress: 0.3, minScore: 0.5, nmsIou: DUPLICATE.iou, nmsContain: DUPLICATE.contain,
};
// 頭の切り出しの正方形の一辺の下限（元の写真の画素）
const CROP_MIN_SIDE = 8;
// 顔の下の服の色: 顔の上端から（1 + dy0）〜（1 + dy1）× 顔の高さ、幅は顔の wMul 倍。
// own = チームの色に当てはまる（teamScore ≥ ownMin）、other = 当てはまらず（< otherMax）はっきりした色がある、ほかは不明
export const FACE_COLOR = { dy0: 0.2, dy1: 2, wMul: 1.5, ownMin: 1, otherMax: 0.3, vividMin: 0.12 };
// 顔が属する人: 顔の中心が四角の上部（上端 −5%〜35%。短い四角では顔の高さの 1.5 倍まで）にあり、
// 顔の高さが四角の高さの 3〜50%。y1 の 35% は試作3 で決めた値で、geometry.js の FACE_ZONE.h（顔付近）とは別に扱う
export const FACE_HEAD = { x0: 0, x1: 1, y0: -0.05, y1: 0.35, yFace: 1.5, rmin: 0.03, rmax: 0.5 };
// 四角なしの顔・穴の顔を隠す範囲: 顔の枠を、長辺の ORPHAN_PAD 倍ずつ上下左右に広げる
export const ORPHAN_PAD = 1;
// 強さ（0〜1）がこれ未満なら「見えている」
export const VISIBLE_MAX = 0.5;
// くり抜くぼかさない人の形（Task 12）: 四角の上 headH（頭の高さ）は中央の headW（頭の幅）だけ、その下は四角の幅いっぱい
// （頭の横に重なった後ろの人の顔は隠したままにする。試算のネット際の漏れ）。
// footH（Task 12b）: 体の形を四角の下端から四角の高さのこの割合だけ下に伸ばす（写真の下端で止める）。検出の四角が足先まで
// 届かず、はみ出した足に後ろのモザイクがかかっていたため。値は評価の表（tools/eval.mjs の --cut-sweep）で、足元がぼける子が
// いちばん減る値
export const KEPT_SHAPE = { headH: 0.25, headW: 0.5, footH: 0.15 };
// くり抜いた残りを分ける cutRect と、かけらの下限 MIN_PIECE は geometry.js にある（動かしたモザイクの判定と同じものを
// 使うため）。ここからも export する
export { MIN_PIECE, MIN_REMAIN, cutRect };
// 穴の顔を隠す範囲から外す本人の顔の枠を、長辺のこの割合ずつ広げる（顔の枠の外の額・あごまで隣の範囲がかからないように）
export const SELF_PAD = 0.3;

const ALL = { x0: 0, x1: 1, y0: 0, y1: 1 };

// ---- 検出（detector.js が使う。切り出しと重複の統合は純粋関数） ----

// 人の四角（元の写真の座標）ごとの頭の切り出し（正方形）。workScale は作業用画像 ÷ 元の写真
export function headCrops(rects, W, H, workScale = 1) {
  const minSide = FACE_FIND.minSide / workScale;
  const crops = [];
  for (const r of rects) {
    const side = Math.max(r.w * FACE_FIND.sideW, r.h * FACE_FIND.sideH, minSide);
    for (const s of FACE_FIND.scales) crops.push(squareAround(r.x + r.w / 2, r.y + r.h * FACE_FIND.headY, side * s, W, H, CROP_MIN_SIDE));
  }
  return crops;
}

// 切り出しごとの検出をまとめる: 点数 minScore 以上を、点数の高い順に、重なる（IoU・包含がしきい値を超える）ものを
// 捨てて残す（しきい値ちょうどは残す。strict）
export function mergeFaces(list) {
  const keep = [];
  const dup = { iou: FACE_FIND.nmsIou, contain: FACE_FIND.nmsContain, strict: true };
  for (const f of [...list].filter((q) => q.score >= FACE_FIND.minScore).sort((a, b) => b.score - a.score)) {
    if (keep.some((k) => isDuplicate(k.rect, f.rect, dup))) continue;
    keep.push(f);
  }
  return keep;
}

// 顔の下の服の範囲（元の写真の座標、写真の中に切り詰め）
export function belowZone(rect, W, H) {
  const cx = rect.x + rect.w / 2, w = rect.w * FACE_COLOR.wMul;
  const y0 = rect.y + rect.h * (1 + FACE_COLOR.dy0), y1 = rect.y + rect.h * (1 + FACE_COLOR.dy1);
  return clampRect({ x: cx - w / 2, y: y0, w, h: y1 - y0 }, W, H);
}

// 顔の下の服の色の特徴（チームの色に依存しない。チームの色が後で変わっても検出をやり直さないため）。
// img は rect を含む画素（元の写真の画素。detector.js は範囲だけを切り出して rect をその中の座標にして渡す）
export function faceFeatures(img, rect, sceneVivid) {
  const b = hueHistogram(img, rect, ALL, MARK_LEVELS.bright.vMin);
  const d = hueHistogram(img, rect, ALL, MARK_LEVELS.dark.vMin);
  const torsoSig = colorSignature(img, rect, { ...ALL, achromaWeight: 0.5 });
  const vh = hueHistogram(img, rect, ALL, VIVID.vMin, VIVID.sMin).hue;
  const bins = hueRange(vh, sceneVivid ?? null, 0);
  return { mark: { bright: b.hue, dark: d.hue, darkFrac: b.darkFrac }, torsoSig, vivid: bins.length ? markAmount(vh, bins).mark : 0 };
}

// ---- 色と役割 ----

// 'own'（自チームの色）/'other'（別のはっきりした色）/'unknown'。特徴が無い（範囲が小さすぎる）顔は不明
export function faceClass(face, team) {
  if (!face.mark || !face.torsoSig) return 'unknown';
  const s = teamScore({ mark: face.mark, torsoSig: face.torsoSig }, team, { strict: true }) ?? 0;   // 緩めた基準は使わない（Task 11a）
  if (s >= FACE_COLOR.ownMin) return 'own';
  return s < FACE_COLOR.otherMax && (face.vivid ?? 0) >= FACE_COLOR.vividMin ? 'other' : 'unknown';
}

export function classifyFaces(faces, team) {
  return faces.map((f) => ({ ...f, cls: faceClass(f, team) }));
}

// 顔（の枠）が頭の位置にある人の四角
export function headBoxes(rect, persons) {
  const A = FACE_HEAD;
  const c = centerOf(rect);
  return persons.filter((r) => {
    const b = r.rect, ratio = rect.h / b.h;
    const yMax = b.y + Math.max(A.y1 * b.h, A.yFace * rect.h);
    return c.x >= b.x + A.x0 * b.w && c.x <= b.x + A.x1 * b.w && c.y >= b.y + A.y0 * b.h && c.y <= yMax &&
      ratio >= A.rmin && ratio <= A.rmax;
  });
}

// 顔の周りを隠す範囲。ぼかしの強さは囲んでぼかした範囲と同じ式（area。blur.js の areaSigmaFor）。人の式だと、
// 顔の 3 倍の四角の高さ × 9% ＝ 顔の高さの約 0.27 倍しかなく弱いため（最終レビュー I2）
export function orphanRect(rect) {
  const s = Math.max(rect.w, rect.h) * ORPHAN_PAD;
  return { x: rect.x - s, y: rect.y - s, w: rect.w + 2 * s, h: rect.h + 2 * s, area: true };
}

// ---- くり抜き（Task 12） ----

// ぼかさない人の形（2 つの四角: 頭の高さの中央と、その下の全幅。体は下に foot（四角の高さの割合）だけ伸ばし、写真の
// 高さ H で止める）
export function keptShape(rect, H = Infinity, foot = KEPT_SHAPE.footH) {
  const { headH, headW } = KEPT_SHAPE;
  const y = rect.y + rect.h * headH;
  const bottom = Math.max(y, Math.min(H, rect.y + rect.h * (1 + foot)));
  return [
    { x: rect.x + (rect.w * (1 - headW)) / 2, y: rect.y, w: rect.w * headW, h: rect.h * headH },
    { x: rect.x, y, w: rect.w, h: bottom - y },
  ];
}

// くり抜く人: ぼかさない人（自チームの子・タップで残した人）。× で消した人（removed。editor.js の removeBox）は除く
// （消したモザイクの範囲だけが見えるように。消した人がほかの自動のモザイクをくり抜かない）
export function cutterPersons(state) {
  return state.regions.filter((r) => r.kind === 'person' && !r.hide && !r.removed);
}

// くり抜かれる範囲か: 自動のぼかし（ぼかす人・実際にぼかす安全網・動かした自動のモザイク）。利用者がぼかすにしたもの
// （囲んだ範囲・設定画面でぼかすにした人とその安全網。editor.js の userHide）はくり抜かない
export function cuttable(regions, r) {
  if (r.kind !== 'person' && r.kind !== 'guard' && r.kind !== 'moved') return false;
  return guardHidden(regions, r) && !userHide(regions, r);
}

// ---- モザイクの計画 ----

// 顔ごとの役割と、モザイクの計画（元の写真の座標）。faces は classifyFaces の結果（写真ごとに固定の並び）。null なら
// 顔の検出が無い（くり抜きは行い、穴の顔・四角なしの顔を隠す範囲は無い）。opts.cut = false で、くり抜かない計画（評価の比べる元）。
// opts.foot は KEPT_SHAPE.footH の代わりの値（評価で値を変えて数えるときだけ使う）。
// 戻り値 plan: { W, H, faces, roles, orphans, cutters, parts, hide, keep }
//   roles[i]: { cands（頭の位置にある人の id）, orphan, hole（穴の顔を足した範囲の id） }
//   orphans: 四角なしの顔を隠す範囲 [{ faceIndex, rect }]（編集画面の別のモザイク。editor.js の blurBoxes）
//   cutters: くり抜く人 [{ id, rect, shape }]
//   parts: くり抜いた範囲の id → { pieces（かけら）, dropped（作らなかったかけら）, faces: [{ faceIndex, rect }]（穴の顔）,
//          gone?（残りが MIN_REMAIN 未満でモザイクごと作らなかったときの { rect: 元の四角, blurH }。pieces は空。穴の顔は作る） }
//   hide: ぼかす範囲（blur.js に渡す形。of にどの範囲・顔のものか（範囲の id か −(顔の番号 + 1)）を持つ。穴の顔は face に顔の番号も）。
//   keep: ぼかさない範囲（囲んで［ぼかさない］。アプリでは Task 9 から作らないが、評価の囲んだ範囲の判定が使う）
export function facePlan(state, faces, W, H, opts = {}) {
  const regions = state.regions;
  const persons = regions.filter((r) => r.kind === 'person');
  const list = faces ?? [];
  const cutOn = opts.cut !== false;
  const cutterPs = cutOn ? cutterPersons(state) : [];
  const cutterIds = new Set(cutterPs.map((k) => k.id));
  const members = regions.filter((r) => r.kind !== 'keep' && guardHidden(regions, r));
  // くり抜く前のぼかす範囲（四角なしの顔の判定に使う。Task 6e と同じ）
  const base = members.map((r) => hideEntry(regions, r));
  // 利用者がぼかしの四角の × で消した顔（editor.js の removeBox。kind 'faceoff'）は隠さない
  const off = new Set(regions.filter((r) => r.kind === 'faceoff').map((r) => r.faceIndex));
  const roles = list.map((f, i) => {
    const cands = headBoxes(f.rect, persons);
    const c = centerPx(f.rect);
    return {
      cands: cands.map((r) => r.id),
      // 今見えている（くり抜く前の範囲での強さが顔の中心で VISIBLE_MAX 未満）
      orphan: cands.length === 0 && f.cls !== 'own' && !off.has(i) && hideAlphaAt(base, c.x, c.y, W, H) < VISIBLE_MAX,
      hole: null,
    };
  });
  const orphans = list.map((f, i) => (roles[i].orphan ? { faceIndex: i, rect: orphanRect(f.rect) } : null)).filter(Boolean);
  // くり抜く人の本人とみなす顔（ownSelf）: その人の頭の位置にあり、顔の下が自チームの色（own）の顔か、その人の頭の位置にある
  // 顔がそれ 1 つだけで、別のはっきりした色（other）でない顔。1 つの人の検出の四角に 2 人の頭が入っていると、頭の位置の顔を
  // すべて本人とみなすと隣の他人の顔が穴から見える（評価の正解の状態で 4 件・囲んだ範囲で 3 件）ため、設計メモの「頭の位置に
  // ある顔は本人とみなす」を、色で本人と言えるか 1 つだけのときに絞った（迷ったら隠す。利用者に確認する）
  // 頭の位置に利用者がぼかすにした人（hide かつ touched。設定画面の見分けに使えなかった人）がいる顔は本人とみなさない
  // （利用者の「ぼかす」が勝つ。同じ子の別の検出の四角がぼかさないでくり抜いても、その顔は穴の顔として隠す）
  const zoneCount = new Map();
  for (const role of roles) for (const id of role.cands) if (cutterIds.has(id)) zoneCount.set(id, (zoneCount.get(id) ?? 0) + 1);
  const userHid = new Set(persons.filter((r) => r.hide && r.touched).map((r) => r.id));
  const ownSelf = (i) => !roles[i].cands.some((id) => userHid.has(id)) && roles[i].cands.some((id) => cutterIds.has(id) &&
    (list[i].cls === 'own' || (list[i].cls !== 'other' && zoneCount.get(id) === 1)));
  // 本人とみなす顔の枠（まわりに SELF_PAD ずつ広げたもの）。穴の顔を隠す範囲（顔の 3 倍）とその縁が、すぐ隣の子の顔に
  // かからないように、その範囲の holes にする（隠す顔の枠に重なるものは、広げない枠にし、それも重なれば除く。隠す顔は必ず
  // 全部隠す）
  const selfRects = list.filter((_, i) => ownSelf(i)).map((f) => f.rect);
  // くり抜く人の形: 頭の高さ（上 25% の中央 50%）も、本人の顔が見つからなくてもいつもくり抜く（Task 12b の方針の変更。
  // a9c8216 の「本人の顔が見つかったときだけ」はやめた。自チームの子をぼかさないことを優先する）
  const cutters = cutterPs.map((r) => ({ id: r.id, rect: r.rect, shape: keptShape(r.rect, H, opts.foot) }));
  const shapes = cutters.flatMap((k) => k.shape);
  const selfHoles = (hidden) => selfRects.map((s) => {
    const p = Math.max(s.w, s.h) * SELF_PAD;
    const wide = { x: s.x - p, y: s.y - p, w: s.w + 2 * p, h: s.h + 2 * p };
    return !rectsOverlap(wide, hidden) ? wide : !rectsOverlap(s, hidden) ? s : null;
  }).filter(Boolean);
  const parts = new Map();
  const hide = [];
  // 穴の顔: 引いた所（holeArea）にかかる検出顔のうち、くり抜く人の本人とみなす顔（ownSelf）と、四角なしの顔として隠す顔と、
  // 利用者が顔だけの小さなモザイクとして消した・動かした顔（off。editor.js の blurBoxes。2026-12-09）を除いたもの。同じ顔は
  // 1 回だけ（先の範囲のもの。消した顔を、重なるほかの範囲が拾い直さない）。hide に足し（face に顔の番号を付ける。評価が
  // 消した範囲を数えるため）、[{ faceIndex, rect }] を返す
  const addHoleFaces = (r, holeArea, droppedMosaic = false) => {
    const holeFaces = [];
    list.forEach((f, i) => {
      const role = roles[i];
      if (role.orphan || role.hole !== null || off.has(i) || ownSelf(i)) return;
      if (!holeArea.some((q) => rectsOverlap(q, f.rect))) return;
      if (droppedMosaic) {
        const { x, y } = centerOf(f.rect);
        if (shapes.some((shape) => rectContains(shape, x, y))) return;
      }
      role.hole = r.id;
      const rect = orphanRect(f.rect);
      holeFaces.push({ faceIndex: i, rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } });
      const keepSelf = selfHoles(f.rect);
      hide.push({ ...rect, of: r.id, face: i, ...(keepSelf.length ? { holes: keepSelf } : {}) });
    });
    return holeFaces;
  };
  for (const [k, r] of members.entries()) {
    const entry = { ...base[k], of: r.id };
    if (!cutters.length || !cuttable(regions, r)) { hide.push(entry); continue; }
    const { pieces, dropped, cut } = cutRect(r.rect, shapes);
    // 動かした自動のモザイクがくり抜くとほとんど消える（かけらが 1 つも残らない）ときは、くり抜かない（利用者がわざとそこへ
    // 置いたとみなす。editor.js の moveKind と同じ決まり。動かした後にくり抜く人が増えたときも、選べないモザイクを残さない）
    if (r.kind === 'moved' && !pieces.length) { hide.push(entry); continue; }
    // 自動のモザイク（動かしていないもの）で、残るかけらの合計が元の四角の MIN_REMAIN 未満なら、そのモザイクごと作らない
    // （2026-12-09。子と子の間の細いかけらだけのモザイクは見えにくく直しにくい。見えた相手は利用者が囲む）。
    // かけらは dropped に入れ、形を空にする（blurBoxes は形の無いモザイクを並べない。評価はくり抜いてよい所に数える）。
    // 穴の顔（見つかった他人の顔）は、くり抜いたときと同じに隠す（2026-12-09 の最終レビュー I1。細いかけらは出さないが、
    // 見つかった顔は隠す。この範囲の形は穴の顔だけになり、顔だけの小さなモザイクとして選べて消せる。編集画面では顔ごとの
    // モザイク（kind 'face'。外枠は顔の四角）として並ぶ。editor.js の blurBoxes）。
    // 動かしたモザイク（'moved'）は利用者が置いたものなので、上の決まりのまま
    if (r.kind !== 'moved' && cut && unionArea(pieces) < MIN_REMAIN * area(r.rect)) {
      const all = [...dropped, ...pieces];
      const holeArea = [...shapes.map((s) => inter(s, r.rect)).filter((q) => q.w > 0 && q.h > 0), ...all];
      const faces = addHoleFaces(r, holeArea, true);
      parts.set(r.id, { pieces: [], dropped: all, faces, gone: { rect: r.rect, blurH: r.kind === 'guard' ? r.blurH : r.rect.h } });
      continue;
    }
    // かけらは元の四角のぼかした絵（src）を、元の強さ（blurH）で貼る。ぼけの縁はぼかさない人の形（holes）に入れない
    const blurH = r.kind === 'guard' ? r.blurH : r.rect.h;
    const own = { blurH, src: r.rect, holes: shapes, of: r.id };
    if (!cut) { hide.push({ ...entry, ...own }); continue; }
    for (const p of pieces) hide.push({ x: p.x, y: p.y, w: p.w, h: p.h, ...own });
    // 穴の顔: 引いた所（ぼかさない人の形と四角の重なり・作らなかったかけら）にかかる検出顔
    const holeArea = [...shapes.map((s) => inter(s, r.rect)).filter((q) => q.w > 0 && q.h > 0), ...dropped];
    parts.set(r.id, { pieces, dropped, faces: addHoleFaces(r, holeArea) });
  }
  for (const o of orphans) hide.push({ ...o.rect, of: -(o.faceIndex + 1) });
  return {
    W, H, faces: list, roles, cutters, parts,
    orphans: orphans.map((o) => ({ faceIndex: o.faceIndex, rect: { x: o.rect.x, y: o.rect.y, w: o.rect.w, h: o.rect.h } })),
    hide,
    keep: keepRects(state),
  };
}

function inter(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

// 点 (x, y) の最終のぼかしの強さ（保存される画像での強さ。0〜1。blur.js の hideAlphaAt と同じ）
export function strengthAt(plan, x, y) {
  return hideAlphaAt(plan.hide, x, y, plan.W, plan.H, plan.keep);
}

// 画像全体の最終のぼかしの強さ（Float32Array、W×H。評価で使う）
export function strengthMap(plan) {
  return hideAlphaMap(plan.W, plan.H, plan.hide, plan.keep);
}

// 消したモザイクの所（rects。写真の座標の四角の並び）に、保存される画像でまだぼける所（強さ VISIBLE_MAX 以上）が
// STILL_MIN 以上の割合あるか。各四角の n × n の格子の点（辺から 1/(2n) の内側）を、四角の面積の重みで数える
// （先の四角に入る点は数えない）。消した後に、重なったほかのモザイクがかかったままかの知らせ（端に隣のモザイクが
// 少しかかるだけでは知らせない。fix round 2 N-2）
export const STILL_MIN = 0.2;
export function stillBlurred(plan, rects, n = 5) {
  let total = 0, blurred = 0;
  rects.forEach((r, k) => {
    const w = area(r) / (n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = r.x + (r.w * (i + 0.5)) / n, y = r.y + (r.h * (j + 0.5)) / n;
        if (rects.slice(0, k).some((q) => rectContains(q, x, y))) continue;
        total += w;
        if (strengthAt(plan, x, y) >= VISIBLE_MAX) blurred += w;
      }
    }
  });
  return total > 0 && blurred / total >= STILL_MIN;
}

// 顔の枠 rect の中心が、保存される画像でまだぼけるか（顔を隠す範囲を消した後の知らせ。fix round 3）
export function faceCenterBlurred(plan, rect) {
  return strengthAt(plan, rect.x + rect.w / 2, rect.y + rect.h / 2) >= VISIBLE_MAX;
}
