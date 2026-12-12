// 「モザイクをかけない人を選ぶ画面」（チームの色の画面）で使う計算（タップ・明るくする人・判定のやり直し）。DOM に依存しない。
import { decide, toPerson, similarity, SAME_SIM_MIN } from './classify.js';
import { createState, personGroups } from './editor.js';
import { tapTarget, pickUse } from './candidates.js';
import { smallestIndex } from './geometry.js';

// 検出の結果（detector.js の analyzePhoto の dets・guards）から、チームの色 team で判定した編集状態を作る。
// アプリ（ui/session.js）と評価（dev/evalcore.js）が同じ組み立てを使う
export function stateFromDets(dets, team, imageHeight, guards = null) {
  return createState(dets.map((d) => toPerson(d, team, imageHeight)), guards ?? []);
}

// 光らせる人: 判定でぼかさない人と同じ条件
export function matchingIds(regions, team, imageHeight) {
  if (!team) return [];
  return regions
    .filter((r) => r.kind === 'person' && !r.small && r.torsoSig && decide(r, team, imageHeight) === 'keep')
    .map((r) => r.id);
}

// ---- 「モザイクをかけない人を選ぶ画面」（Task 11b。設計メモの同じ名前の節と、その追記） ----
// 画面の選び方 sel: { picks: [{ id, pick }]（手がかりの色。足した人の id）, tapped: [id]（タップして残す人）,
//   removed: [id]（明るい人をもう一度タップして外した人。色で明るくならないように覚える） }
// 残す・外すは、ほぼ同じ人の枠のまとまり（editor.js の personGroups。編集画面のモザイクのまとまりと同じ）ごと。
// 決め方は 'mark' に固定（候補の画面がなくなったため。目印の無い pick は「同じ服」で当てる）。色は次回に引き継がない

export const RULE = 'mark';
export const emptySelection = () => ({ picks: [], tapped: [], removed: [] });

export function selectionTeam(sel) {
  return sel.picks.length ? { picks: sel.picks.map((p) => p.pick), rule: RULE } : null;
}

// 2 つの選び方が同じか（手がかりの色・タップした人・外した人。並びは問わない）。選ぶ画面で何もタップせずに［＜］［＞］で
// 離れた写真は下書きにしない（写真をめくっただけで、あとで確認した色が入らなくならないように。ui/session.js の keepDraft）
export function sameSelection(a, b) {
  const same = (x, y) => x.length === y.length && x.every((v) => y.includes(v));
  return same(a.picks.map((p) => p.pick), b.picks.map((p) => p.pick)) && same(a.tapped, b.tapped) && same(a.removed, b.removed);
}

// 人の枠の id → その人のまとまりの id の配列
function groupIndex(regions) {
  const map = new Map();
  for (const g of personGroups(regions.filter((r) => r.kind === 'person')).values()) {
    const ids = g.map((r) => r.id);
    for (const id of ids) map.set(id, ids);
  }
  return map;
}

// 明るくする人（残す人）: 色で当てはまる人とタップした人（まとまりごと）から、外した人を除く
export function litIds(regions, imageHeight, sel, groups = groupIndex(regions)) {
  const lit = new Set();
  for (const id of [...matchingIds(regions, selectionTeam(sel), imageHeight), ...sel.tapped]) {
    for (const g of groups.get(id) ?? [id]) lit.add(g);
  }
  for (const id of sel.removed) lit.delete(id);
  return lit;
}

// 新しい手がかりの色が、すでに選んだ色に似ているか（似ていれば色を増やさず、その人だけを残す。色が増えるほど相手を
// 同じ色と間違えやすいため）。目印どうしは同じ明るさの段階で色相の区分が 1 つでも重なれば、目印の無い服どうしは
// 「同じ服」の基準（SAME_SIM_MIN）以上なら似ている
export function similarPick(pick, picks) {
  return picks.some((q) => (pick.bins && q.bins
    ? q.level === pick.level && q.bins.some((b) => pick.bins.includes(b))
    : !pick.bins && !q.bins && similarity(pick.sig, q.sig) >= SAME_SIM_MIN));
}

// タップ 1 回（画面と評価が同じものを使う）。regions: 写真の人物、(x, y): 写真の座標。
// pickAt(index): 押した所から色を取る（candidates.js の pickAtTap の結果 { reason, pick }）。
// pickInBox(index): 人の四角から色を取る今までの道（classify.js の makePick）。どちらも画素に触るので呼ぶ側が渡す。
// 押した所に明るい人の枠があれば、暗い枠より先にそれを選んで外す（重なった所で明るい人を外せるように）。
// 戻り値 { sel, result, added, ids }（ids: 残した・外したまとまり）。result:
//   'noperson'  押した所に選べる人がいない（sel は変えない）
//   'removed'   明るい人をまとまりごと外した。その人がタップで足した色があれば、その色も外す（間違えて相手をタップしたときに
//               1 回で戻せるように）。色で明るくなっただけの人（タップしていない人）を外したときは、その人だけを外して色は
//               残す（同じユニフォームの写真 NG の子を外しても、仲間は明るいまま。Task 11b fix round 2）
//   'ok' | 'plain'  そのまとまりを残した（色を足したかは added）。'plain' は押した所に目印が無く、人の四角から取った
//   'skin' | 'floor'  肌・床を押した。その人は残すが、色は足さない（知らせは出さない）
//   'unusable'  色を取ったが見分けに使えない（ほかの人と重なっている・脚の高さなど。pickUse）。その人は残すが、色は足さない
export function setupTap(regions, imageHeight, sel, x, y, { pickAt, pickInBox }) {
  const groups = groupIndex(regions);
  const lit = litIds(regions, imageHeight, sel, groups);
  const litHit = smallestIndex(regions, x, y, (r) => r.kind === 'person' && lit.has(r.id));
  if (litHit >= 0) {
    const ids = groups.get(regions[litHit].id) ?? [regions[litHit].id];
    const of = new Set(ids);
    return {
      sel: {
        picks: sel.picks.filter((p) => !of.has(p.id)),
        tapped: sel.tapped.filter((t) => !of.has(t)),
        removed: [...sel.removed.filter((t) => !of.has(t)), ...ids],
      },
      result: 'removed', added: false, ids,
    };
  }
  const index = tapTarget(regions, x, y);
  if (index < 0) return { sel, result: 'noperson', added: false, ids: [] };
  const ids = groups.get(regions[index].id) ?? [regions[index].id];
  const of = new Set(ids);
  const next = { picks: sel.picks, tapped: [...sel.tapped.filter((t) => !of.has(t)), ...ids], removed: sel.removed.filter((t) => !of.has(t)) };
  const at = pickAt(index);
  let result = at.reason;
  let pick = at.reason === 'ok' ? at.pick : at.reason === 'plain' ? pickInBox(index) : null;
  if (pick && pickUse(regions, index, pick) === 'unusable') { pick = null; result = 'unusable'; }
  let added = false;
  if (pick && !similarPick(pick, next.picks.map((p) => p.pick))) {
    next.picks = [...next.picks, { id: regions[index].id, pick }];
    added = true;
  }
  return { sel: next, result, added, ids };
}

// チームの色が変わったときの判定のやり直し（toPerson の決め方）。利用者が触った人の「ぼかす/ぼかさない」は変えない。
// teamScore（服装の記憶で「チームのユニフォームか」を見る値）は全員分を更新する。履歴は積まない
export function decideAll(state, team, imageHeight) {
  const regions = state.regions.map((r) => {
    if (r.kind !== 'person' || !r.torsoSig) return r;
    const p = toPerson(r, team, imageHeight);
    const hide = r.touched ? r.hide : p.decision === 'hide';
    return hide === r.hide && p.teamScore === r.teamScore ? r : { ...r, hide, teamScore: p.teamScore };
  });
  return regions.every((r, i) => r === state.regions[i]) ? state : { ...state, regions };
}

// 設定画面でタップした人の「ぼかす/ぼかさない」を決める（利用者の操作として扱う）。
// pickedIds: ぼかさないに固定する人（タップした人）、hiddenIds: ぼかしたままにする人（外した人。利用者がぼかすにした人として
// 扱うので、そのモザイクはくり抜かない。faces.js の cuttable）
export function markChosen(state, pickedIds, hiddenIds) {
  const picked = new Set(pickedIds), neg = new Set(hiddenIds);
  let changed = false;
  const regions = state.regions.map((r) => {
    const hide = neg.has(r.id) ? true : picked.has(r.id) ? false : null;
    if (hide === null || r.kind !== 'person' || (r.hide === hide && r.touched)) return r;
    changed = true;
    return { ...r, hide, touched: true };
  });
  return changed ? { ...state, regions } : state;
}
