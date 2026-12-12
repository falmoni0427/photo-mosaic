// 検出した枠の統合と、判定に使う色の特徴づけ（DOM・MediaPipe に依存しない。node でも同じ処理を確かめられる）
import { mergeDetections, dropTileFragments, scaleRect, subtractRect, headPoint, faceRect, rectContains, iou, containment, centerOf, FACE_ZONE } from './geometry.js';
import { colorSignature, isSmall, markFeatures, sceneFeatures, vividness, TORSO, BODY } from './classify.js';

// 統合の基準。以前は大きい枠に 85% 以上含まれる小さい枠も重複として消していたが、重なった相手選手の枠が消え、
// 自チームの子と相手が 1 つの枠になって、子を残すと相手の顔が見えた（Task 6b）。包含では消さず（1 を超える値）、
// IoU 0.5 以上の重複だけを消す。IoU 0.7 も試したが、同じ人の枠が 2 つ残る組が増え、自チームの子が減った
export const MERGE = { iouThreshold: 0.5, containThreshold: 1.01 };
// タイルの内側の辺で切れた人の切れ端（上半身だけ・脚だけ）が、全身の枠より点数が高いと
// mergeDetections で全身の枠を消してしまう。内側の辺に接し、より大きい枠にこの割合以上
// 含まれるタイルの検出は、統合の前に捨てる
export const EDGE_COVERED = 0.5;
export const EDGE_EPS = 2;

// raw: [{ rect, score, tile }]（作業用画像の座標、画像内に切り詰め済み）
export function mergePeople(raw, w, h) {
  return mergeDetections(dropTileFragments(raw, w, h, { covered: EDGE_COVERED, eps: EDGE_EPS }), MERGE);
}

// 床などの大きな誤検出を除く。内側の上辺から始まる低い点数の枠だけを調べ、小さい枠は残す。
// 顔の検出に失敗した写真では、枠を除かない。faces は元の写真の座標。
export function largeTileEdgeDetections(merged, faces, { w, h, scale }) {
  if (!faces) return new Set();
  const minSide = Math.max(w, h) * 0.08;
  const centers = faces.map((f) => centerOf(f.rect));
  return new Set(merged.filter(({ rect, score, tile }) => {
    if (!tile || tile.y <= 0 || rect.y > tile.y + EDGE_EPS || score >= 0.4 || Math.min(rect.w, rect.h) < minSide) return false;
    const original = scaleRect(rect, 1 / scale);
    return !centers.some(({ x, y }) => rectContains(original, x, y));
  }));
}

// ■ ぼかすだけの安全網（Task 6d）
// 統合で消した検出（切れ端・IoU の重複）の上の部分（頭・顔の付近。枠の上から band の高さ、幅いっぱい）のうち、
// 残った人の枠のどれにも入っていない所を「ぼかすだけ」の範囲にする。
// CPU（wasm）では枠の分かれ方が変わり、サンプル写真で後ろの人の顔の点を含む 3 つの検出が、統合ですべて消えた
// （別の人の枠を切れ端の「続き」とみなした・IoU で残した枠の上端が顔の 13px 下）。枠が無いと、どの操作でも
// ぼかされず、顔の確認シートにも出ない。検出が分かれ方で揺れても、ぼかす方向にしか倒れないようにする。
// 残った人の枠と重なる所は差し引く。その所はその人の「ぼかす／ぼかさない」に従う（自チームの子の顔に
// 安全網がかかると、タップでも戻せずに顔がぼけるため。サンプル 6 枚で、差し引かずに消した検出の顔付近を
// まるごとぼかすと、own の点が GPU で 2〜5、CPU で 3〜7 ぼけた。差し引く形では点そのものにはかからないが、
// 同じ子の重複から作った安全網が子の枠の辺に接すると、範囲と縁の帯で子の頭がぼけた。そのため下の owners も使う）。
// これは全体制約「残す人の枠を隠す範囲から差し引かない」の例外（作るときに人の枠を差し引く）。
// minSide より細い切れ端は捨てる（顔の判別がつかない細さ。隣のぼかす枠の縁の帯でも少しかかる）。
// 戻り値: [{ rect, blurH, owners }]（作業用画像の座標）。blurH はぼかしの強さを決める高さ（元の検出の高さ）。
// 細い範囲でも、元の人の大きさに見合う強さでぼかすため。
// owners: 消えた検出が、残った人の「同じ人の重複」とみなせるとき、その人の merged での添字（並び順）。
//   残った枠との IoU が統合の基準（MERGE.iouThreshold）以上で（＝統合でその枠に消された重複）、しかも消えた検出の
//   頭（headPoint）がその枠の顔付近（faceRect）にあれば同じ人とみなす。修正ラウンド 2（再レビュー N1）: 以前は頭の
//   位置だけで決めていたので、枠の無い他人の頭の検出が、たまたま子の顔付近に頭の点を持つと子に従い、子をぼかさない
//   にした時点でその他人の頭が見えるおそれがあった（サンプルでは持ち主にした検出の IoU が 0.04〜0.89 とばらついた）。
//   どちらかを満たさなければ持ち主なし（常にぼかす）。IoU 0.6 にすると、サンプル写真の自チームの子の重複（IoU 0.51）が
//   持ち主なしになり、子の頭がまたぼけた。その安全網は、その人自身の
//   頭のはみ出しなので、持ち主の「ぼかす／ぼかさない」に従う（editor.js の guardHidden。持ち主が複数なら、
//   どれかがぼかすならぼかす）。修正ラウンド 1（レビュー I1）: CPU でサンプル写真の自チームの子の
//   重複 2 つから作った安全網が子の枠の左の辺に接し、頭の後ろ半分と耳がタップでも戻せずにぼけたため。
//   持ち主の無い安全網（どの人の顔付近にも頭が無い検出から作ったもの）は常にぼかす
// band は顔付近の高さ（geometry.js の FACE_ZONE.h と同じ意味）
// skipContain: 持ち主の無い消えた検出の頭が残った枠の中にあり、検出の面積のこの割合以上がその枠に入っているときは
// 安全網を作らない（R4c。ずれた複製・切れ端から薄い背景だけの帯ができるのを防ぐ）。
// 0.55 なのは、顔を隠している 51% と 48% の帯を残すため（これより下げるとその帯が消えて顔が漏れる）
export const GUARD = { band: FACE_ZONE.h, minSide: 8, skipContain: 0.55 };
export function uncoveredHeads(raw, merged) {
  const kept = new Set(merged);
  const keptRects = merged.map((d) => d.rect);
  const out = [];
  for (const d of raw) {
    if (kept.has(d)) continue;
    let pieces = [{ x: d.rect.x, y: d.rect.y, w: d.rect.w, h: d.rect.h * GUARD.band }];
    for (const k of keptRects) pieces = pieces.flatMap((p) => subtractRect(p, k));
    pieces = pieces.filter((p) => p.w >= GUARD.minSide && p.h >= GUARD.minSide);
    if (!pieces.length) continue;
    const head = headPoint(d.rect);
    const owners = [];
    keptRects.forEach((k, i) => {
      if (iou(d.rect, k) >= MERGE.iouThreshold && rectContains(faceRect(k), head.x, head.y)) owners.push(i);
    });
    // R4c: 持ち主が無く、頭の点が残った枠の中にあり、検出の面積の 55% 以上がその同じ枠に入っているものは、
    // その枠のずれた複製・切れ端なので安全網を作らない（作ると枠のすぐ外の薄い背景だけの帯になる）
    if (!owners.length && keptRects.some((k) => rectContains(k, head.x, head.y) && containment(d.rect, k) >= GUARD.skipContain)) continue;
    for (const p of pieces) out.push({ rect: p, blurH: d.rect.h, owners });
  }
  return out;
}

// 安全網の範囲を元の解像度の座標（÷ workScale）に戻す
export function scaleGuards(guards, workScale) {
  const back = 1 / workScale;
  return guards.map((g) => ({ rect: scaleRect(g.rect, back), blurH: g.blurH * back, owners: g.owners ?? [] }));
}

// 統合した検出（作業用画像 img の座標）に色の特徴を付け、元の解像度の座標（÷ workScale）に戻す。
// scene（写真全体の色相）は、設定画面でタップした子の目印を取るときに使う
export function describePeople(img, merged, workScale) {
  const scene = sceneFeatures(img);
  const back = 1 / workScale;
  const dets = merged.map((d) => ({
    rect: scaleRect(d.rect, back),
    score: d.score,
    small: isSmall(d.rect, img.height),
    torsoSig: colorSignature(img, d.rect, TORSO),
    bodySig: colorSignature(img, d.rect, BODY),
    mark: markFeatures(img, d.rect),
    vivid: vividness(img, d.rect, scene.vivid),
  }));
  return { dets, scene };
}
