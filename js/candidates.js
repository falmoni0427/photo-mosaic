// 選ぶ画面のタップで選ぶ人と、タップから取った色を見分けに使えるか（DOM に依存しない。teamcolor.js の setupTap が使う）。
// 候補の画面（案 A・B・C）はなくした（Task 11b）。ファイルの名前はそのまま
import { pickAtPoint, MEMORY } from './classify.js';
import { rectContains, faceRect, headPoint, smallestIndex, isDuplicate, rectsOverlap, scaleRect } from './geometry.js';

// 設定画面のタップで選ぶ人: 点を含む、小さくない人のうち、点がその人の脚の高さ（枠の上から 65% より下）に
// ないものの中で最小の枠。顔をタップしたとき、後ろに立つ人の脚の枠（黒い服の大人など）を選ばないため
// （fix round 1）。当てはまる枠が無ければ、点を含む最小の枠。people: [{ rect, small, torsoSig }]、戻り値は添字か -1。
// 65% は「脚の高さ」の境で、geometry.js の FACE_ZONE（顔付近の 35%）とは別に決めた値
export const TAP_MAX_REL_Y = 0.65;
export function tapTarget(people, x, y) {
  const usable = (p) => (!p.kind || p.kind === 'person') && !p.small && !!p.torsoSig;
  const best = smallestIndex(people, x, y, (p) => usable(p) && !((y - p.rect.y) / p.rect.h > TAP_MAX_REL_Y));
  return best >= 0 ? best : smallestIndex(people, x, y, usable);
}

// 設定画面のタップで、押した所から色を取る（Task 11a。画面の配線は Task 11b）。regions: 写真の人物（写真の座標）、
// img: 表示用の縮小の画素、k: 縮小 ÷ 写真、scene: 写真の scene、(x, y): 写真の座標。
// 押した人（tapTarget）がいなければ 'noperson'。いれば classify.js の pickAtPoint の結果に index（その人の添字）を足して返す:
//   'ok'     pick を手がかりの色にする（pickUse が 'unusable' でなければ）
//   'plain'  目印が無い（白・黒・灰の服など）。人の四角から取る makePick → pickUse の流れに回す
//   'skin' / 'floor' / 'outside'  服を押していない。色にしない（押した人は残す。知らせは出さない）
export function pickAtTap(regions, img, k, scene, x, y) {
  const index = tapTarget(regions, x, y);
  if (index < 0) return { reason: 'noperson', pick: null, index };
  const r = regions[index].rect;
  const res = pickAtPoint(img, x * k, y * k, scene, { ...regions[index], rect: scaleRect(r, k) });
  // タップした所（枠の左・上から何割か）を makePick と同じく付ける（pickUse の脚の高さの確かめに使う。端末には保存しない）
  const pick = res.pick && { ...res.pick, tapRelX: r.w > 0 ? (x - r.x) / r.w : 0.5, tapRelY: r.h > 0 ? (y - r.y) / r.h : 0 };
  return { reason: res.reason, pick, index };
}

// タップした人の使い方（fix round 1・2）。regions: 写真の人物、i: タップした人の添字、pick: makePick の結果
//   'mark'   目印が取れた。チームの色の種にする
//   'seed'   目印は取れないが、ほかの人と重なっていない・はっきりした色を持たない枠。「同じ服」の種にしてよい
//            （白・黒・灰のユニフォームや、目印にしない紺のユニフォームのチームのため）
//   'unusable' 目印が取れず、ほかの人と重なっている、またははっきりした色を持つ枠（自チームと相手が 1 つになった枠、
//            相手だけの枠のおそれがある）。種にも、端末への保存にも使わず、その枠はぼかしたままにする
//            （サンプル写真で子と相手が 1 つになった枠は、相手の服の色がはっきり写っているのに床と同じ色相で
//            目印にできなかった）
//   指のずれへの備え（fix round 3）:
//   - タップがその枠の脚の高さ（TAP_MAX_REL_Y より下。tapTarget のよけ先が無かったとき）なら、目印があっても
//     'unusable'。顔の少し外をタップすると、後ろに立つ相手・審判の枠を脚の高さで選ぶことがあるため
//     （サンプル写真の 2 か所で、後ろに立つ大人・相手の枠を選んだ）
//   - 目印の無い枠は、タップした所がほかの人の枠の中でもあれば 'unusable'（どちらの人の服か分からない）。
//     サンプル写真で、自チームの顔の少し上をタップすると、机と後ろに立つ人の脚を含む枠が「同じ服」の種になったため
//   - 目印の無い枠は、その枠の上の部分（顔付近 faceRect）に、ほかの人の枠（小さい枠も含む）の頭があれば 'unusable'
//     （Task 6d）。CPU（wasm）でサンプル写真の自チームの子の顔の右上をタップすると、子の枠の分かれ方が変わって
//     重なりの基準（overlapsOther）をわずかに下回り、近くの相手の枠を「同じ服」の種にした。その相手の頭には
//     小さい枠が重なっていた。重なりの基準の余裕を広げるのではなく、選んだ枠の頭の所に別の枠の頭がある
//     （= その枠が誰の服か確かでない）ことで外す。ただし、その小さい枠は相手自身の重複の枠のようで、出るかどうかは
//     枠の分かれ方しだいだった（レビュー I3）。そこで修正ラウンド 1 で、小さい枠に頼らない条件も足した:
//     選んだ枠の顔付近が、ほかの小さくない人の顔付近と重なれば 'unusable'（faceHitsFace）。この例では相手の顔付近が
//     子の顔付近と重なるので、小さい枠が無くても外れる
export function pickUse(regions, i, pick) {
  if ((pick.tapRelY ?? 0) > TAP_MAX_REL_Y) return 'unusable';
  if (pick.bins) return 'mark';
  if (overlapsOther(regions, i) || (regions[i].vivid ?? 0) >= MEMORY.vividMax || tapInOther(regions, i, pick) ||
    headInTop(regions, i) || faceHitsFace(regions, i)) return 'unusable';
  return 'seed';
}

// i 番の人の枠の顔付近（faceRect）が、ほかの小さくない人の枠の顔付近と重なるか（重なりの面積が 0 より大きい）
export function faceHitsFace(people, i) {
  const f = faceRect(people[i].rect);
  return people.some((p, j) => j !== i && (!p.kind || p.kind === 'person') && !p.small && rectsOverlap(faceRect(p.rect), f));
}

// i 番の人の枠の上の部分（顔付近）に、ほかの枠（小さい枠も含む。同じ人の重複の枠でも当たる）の頭（headPoint）があるか
export function headInTop(people, i) {
  const top = faceRect(people[i].rect);
  return people.some((p, j) => {
    if (j === i || (p.kind && p.kind !== 'person')) return false;
    const h = headPoint(p.rect);
    return rectContains(top, h.x, h.y);
  });
}

// タップした所（pick.tapRelX・tapRelY）が、i 番の人のほかに、小さくない人の枠の中にもあるか
function tapInOther(people, i, pick) {
  const r = people[i].rect;
  const x = r.x + (pick.tapRelX ?? 0.5) * r.w, y = r.y + (pick.tapRelY ?? 0) * r.h;
  return people.some((p, j) => j !== i && (!p.kind || p.kind === 'person') && !p.small && rectContains(p.rect, x, y));
}

// 枠がほかの人の枠と大きく重なっているか（1 つの枠に 2 人入っている・別の人の枠を選んだおそれがある）。
// 重なりの基準は geometry.js の DUPLICATE（顔の重複の統合と同じ値）。しきい値ちょうども重なりとする（≥）
export function overlapsOther(people, i) {
  const r = people[i].rect;
  return people.some((p, j) => j !== i && (!p.kind || p.kind === 'person') && !p.small && isDuplicate(p.rect, r));
}
