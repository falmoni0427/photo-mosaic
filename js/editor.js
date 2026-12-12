// 編集状態。状態は不変で、各操作は新しい状態を返す。DOM に依存しない。
// 何も変えない操作は同じ状態オブジェクトをそのまま返し、履歴も積まない。
// 編集画面（Task 9）が使う操作は、下の「ぼかしの四角」（blurBoxes・pickBox・removeBox・moveBox）と addHide・undo。
// Task 10 で注視の並び（focusOrder・stepFocus・focusAfterRemove）、足すボタンの四角（addRectIn）、「自分で囲む」の道の
// 状態（emptyState）を足した。
// 人のタップの切り替え・囲んで［ぼかさない］は Task 9 でアプリからなくした。それらの関数（toggleRegion・keepInRect・
// distinctKept・applyRemembered・keptPeopleCount の画面の表示）は、評価（dev/evalcore.js・js/memory.js）・選ぶ画面の人数の
// ために残している。顔の確認シートの関数は Task 12 で消した。評価も使わない regionAt・toggleAt・setAreaKind・removeArea は
// 最終レビュー M4 で消した。
// 下の説明の「タップ」「シート」は、それらがアプリで使われていたときのもの
// 状態の枠の種類: 'person'（人。× で消した人は removed）・'guard'（安全網）・'added'（囲んでぼかした範囲。くり抜かない）・
// 'moved'（自動のモザイクを動かした・大きさを変えた範囲。Task 12。自動のモザイクのまま、くり抜きを作り直す。利用者が
// ぼかすにした人を含む・くり抜くとほとんど消えるときは 'added' にする。moveKind）・
// 'keep'（ぼかさない範囲。アプリではもう作らない）・'faceoff'（人の四角の無い顔を隠す範囲を × で消した印。faces.js の
// facePlan がその顔を隠さない）
import { rectContains, area, containment, faceRect, faceSquare, iou, centerOf, rectInside, cutRect } from './geometry.js';

const MAX_HISTORY = 50;
const MIN_DRAG = 4;

// persons: 人物（toPerson の結果）。id は並び順 + 1（評価の evalcore.js もこれに依存する）。
// guards: ぼかすだけの安全網（analyzePhoto の guards: [{ rect, blurH, owners }]）。kind 'guard' として人の後ろに置く。
// 安全網そのものは、タップ・囲んでぼかさない・服装の記憶・チームの色の判定のどれでも変わらず、
// 人数と顔の確認シートにも入れない（人ではないため。Task 6d）。
// owners（persons の添字）がある安全網は、その人の重複の頭のはみ出しなので、持ち主の「ぼかす／ぼかさない」に
// 従う（guardHidden）。ownerIds に持ち主の人の id を持つ。持ち主の無い安全網は常にぼかす
export function createState(persons, guards = []) {
  const people = persons.map((p, i) => ({
    id: i + 1,
    kind: 'person',
    rect: p.rect,
    hide: p.decision === 'hide',
    touched: false,
    small: !!p.small,
    teamScore: p.teamScore ?? null,
    torsoSig: p.torsoSig ?? null,
    bodySig: p.bodySig ?? null,
    mark: p.mark ?? null,
    vivid: p.vivid ?? 0,
  }));
  const nets = guards.map((g, i) => ({
    id: persons.length + i + 1,
    kind: 'guard',
    rect: g.rect,
    blurH: g.blurH ?? g.rect.h,
    ownerIds: (g.owners ?? []).filter((o) => o >= 0 && o < persons.length).map((o) => o + 1),
    hide: true,
    touched: false,
    small: false,
    teamScore: null,
    torsoSig: null,
    bodySig: null,
    mark: null,
    vivid: 0,
  }));
  return { regions: [...people, ...nets], past: [], nextId: persons.length + guards.length + 1 };
}

// 「自分で囲む」の道（Task 10）の編集状態: 自動のぼかしが 1 つも無い（人も安全網も入れない）。利用者が囲んだ所だけぼかす
export function emptyState() {
  return createState([], []);
}

// 履歴を1件積んで regions を差し替える
function commit(state, regions, nextId = state.nextId) {
  const past = [...state.past, state.regions];
  if (past.length > MAX_HISTORY) past.shift();
  return { regions, past, nextId };
}

// 人の切り替え（アプリでは使っていない。評価の監督・コーチのタップ・テストが使う）。
// ぼかす向きのときだけ、同じ人の重なった枠（samePersonIds）も一緒にぼかす。保存前の確認では
// 外側の枠の顔だけを並べるので、外側だけをぼかすと、内側の枠の顔の一部が見えたままになるため（fix round 2）。
// ぼかさない向きは、タップした枠だけ（fix round 3）。子と相手が 1 つの枠の中に相手だけの枠があると、
// 一緒にぼかさないにすると相手の顔が見えてしまうため（サンプル写真で見つけた例）
// 一緒にぼかした同じ人の枠には、その前の「ぼかす／ぼかさない」と touched を覚えておき（linkedBy・prev）、同じ枠を
// ぼかさない向きにタップしたら元に戻す（修正ラウンド 2、再レビュー N2）。戻さないと、ぼかす → ぼかさないの押し直しで
// 同じ人の枠が「利用者がぼかした」（hide かつ touched）のまま残り、顔の守り（faces.js。利用者のぼかすが勝つ）で
// ぼかさないにした子の顔がぼけたままになる。一緒にぼかす前の状態に戻すだけなので、もとからぼかしていた枠
// （上の例の相手だけの枠など）はぼかすのまま
export function toggleRegion(state, id) {
  const target = state.regions.find((r) => r.id === id);
  if (!target || target.kind === 'keep' || target.kind === 'guard') return state;
  if (target.kind === 'added') {
    return commit(state, state.regions.filter((r) => r.id !== id));
  }
  const hide = !target.hide;
  const own = (r) => { const { linkedBy, prev, ...rest } = r; return rest; };
  if (hide) {
    const with_ = new Set(samePersonIds(state, target));
    return commit(state, state.regions.map((r) => {
      if (r.id === id) return { ...own(r), hide: true, touched: true };
      if (!with_.has(r.id)) return r;
      return { ...own(r), hide: true, touched: true, linkedBy: id, prev: { hide: r.hide, touched: r.touched } };
    }));
  }
  return commit(state, state.regions.map((r) => {
    if (r.id === id) return { ...own(r), hide: false, touched: true };
    if (r.linkedBy === id && r.hide && r.prev) return { ...own(r), hide: r.prev.hide, touched: r.prev.touched };
    return r;
  }));
}

// a が b の枠にほぼ（NESTED_KEPT 以上）収まり、顔の位置も重なる（顔の範囲どうしの IoU が SAME_FACE_IOU 以上）。
// 同じ人の 2 つ目の枠とみなす。大きい枠の中の、顔の位置が違う別の人は含めない
export const SAME_FACE_IOU = 0.25;
function nestedSame(a, b) {
  return area(b.rect) > area(a.rect) && containment(a.rect, b.rect) >= NESTED_KEPT &&
    iou(faceRect(a.rect), faceRect(b.rect)) >= SAME_FACE_IOU;
}

// target と同じ人とみなす、ほかの人物の枠の id
export function samePersonIds(state, target) {
  return state.regions
    .filter((r) => r !== target && r.kind === 'person' && (nestedSame(r, target) || nestedSame(target, r)))
    .map((r) => r.id);
}

export function keptPersons(state) {
  return state.regions.filter((r) => r.kind === 'person' && !r.hide);
}

// 保存前の確認に並べるぼかさない人。ほかのぼかさない人の枠にほぼ（85% 以上）収まり、顔の位置も重なる人を除いたもの。
// 包含された枠も別人として残すようにしたので、同じ人の枠が 2 つぼかさないになることがある。
// 同じ顔を 2 度並べないため。顔の位置が違う人（大きい枠の中の別の人）は除かない
// （保存前の確認に顔が出ないと、写真NGの人を見落とすため）
// さらに、外側の枠の顔のアップ（保存前の確認に並べる正方形の切り抜き。faceSquare）に、内側の枠の顔の範囲が
// FACE_COVERED 以上入っているときだけ除く。入っていない顔を並べないと、その人が写ることに気づけないため（fix round 3）。
// 人数の表示は keptPeopleCount（顔のアップの条件は使わずに数える）
export const NESTED_KEPT = 0.85;
export const FACE_COVERED = 0.9;
export function distinctKept(state) {
  const kept = keptPersons(state);
  return kept.filter((a) => !kept.some((b) => b !== a && nestedSame(a, b) &&
    containment(faceRect(a.rect), faceSquare(b.rect)) >= FACE_COVERED));
}

// 選ぶ画面の人数（ui/setup.js）。同じ人の重なった枠（nestedSame）は 1 人と数える
// （以前は編集画面の「ぼかさない人：◯人」にも使っていた。Task 9 でなくした）
export function keptPeopleCount(state) {
  const kept = keptPersons(state);
  return kept.filter((a) => !kept.some((b) => b !== a && nestedSame(a, b))).length;
}

// 囲んで［ぼかさない］の人と範囲への働き: 枠の中心が囲みの中にある人をぼかさないにし、囲みの中に完全に入っている
// 「ぼかす」の四角（囲んでぼかした範囲）を消す（「囲めば戻る」と直感どおりにするため。Task 6c）。exceptId の範囲は触らない
function keepEffect(regions, rect, exceptId = null) {
  const person = (r) => {
    if (r.kind !== 'person') return false;
    const c = centerOf(r.rect);
    return rectContains(rect, c.x, c.y);
  };
  const area = (r) => r.kind === 'added' && r.id !== exceptId && rectInside(r.rect, rect);
  return regions.filter((r) => !area(r)).map((r) => (person(r) && (r.hide || !r.touched) ? { ...r, hide: false, touched: true } : r));
}

// なぞって囲んで「ぼかさない」（アプリでは使っていない。Task 9 でなくした。評価の囲んだ範囲の判定・テストが使う）:
// 上の keepEffect に加え、囲んだ場所そのものを「ぼかさない範囲」（kind 'keep'）にする
// （重なった人の四角・安全網などの自動のぼかしも、その中では外れる。Task 8b。利用者の［ぼかす］には負ける。
// blur.js の優先の順）。取り消し 1 回で全部戻る。小さすぎる囲み（MIN_DRAG 未満）は何もしない
export function keepInRect(state, rect) {
  if (rect.w < MIN_DRAG || rect.h < MIN_DRAG) return state;
  const region = {
    id: state.nextId, kind: 'keep', rect, hide: false, touched: false, small: false,
    teamScore: null, torsoSig: null, bodySig: null, mark: null, vivid: 0,
  };
  return commit(state, [...keepEffect(state.regions, rect), region], state.nextId + 1);
}

export function reclassify(state, decide) {
  let changed = false;
  const regions = state.regions.map((r) => {
    if (r.kind !== 'person' || r.touched) return r;
    const hide = decide(r) === 'hide';
    if (hide === r.hide) return r;
    changed = true;
    return { ...r, hide };
  });
  return changed ? { ...state, regions } : state;
}

// 服装の記憶を当てる。matches(region) が true の、未操作・小さくない・ぼかし中の人をぼかさないにする
// （どの人に当てるかの条件は classify.js の memoryMatches）。履歴は積まない
export function applyRemembered(state, matches) {
  let changed = false;
  const regions = state.regions.map((r) => {
    if (r.kind !== 'person' || r.touched || r.small || !r.hide || !r.bodySig) return r;
    if (!matches(r)) return r;
    changed = true;
    return { ...r, hide: false };
  });
  return changed ? { ...state, regions } : state;
}

function addRegion(state, kind, rect) {
  if (rect.w < MIN_DRAG || rect.h < MIN_DRAG) return state;
  const region = {
    id: state.nextId,
    kind,
    rect,
    hide: kind === 'added',
    touched: false,
    small: false,
    teamScore: null,
    torsoSig: null,
    bodySig: null,
    mark: null,
    vivid: 0,
  };
  return commit(state, [...state.regions, region], state.nextId + 1);
}

export function addHide(state, rect) {
  return addRegion(state, 'added', rect);
}

// 除外範囲（以前の消しゴム。kind 'exclude'）と「全員ぼかす」は Task 6c でなくした。Task 9 で、部分的にぼかしを外すのは
// ぼかしの四角の ×（removeBox）だけになった（囲んで［ぼかさない］の範囲 kind 'keep' はアプリでは作らない）

export function undo(state) {
  if (state.past.length === 0) return state;
  const past = state.past.slice(0, -1);
  return { ...state, regions: state.past[state.past.length - 1], past };
}

// その枠を実際にぼかすか。持ち主のいる安全網は、持ち主のどれかがぼかすならぼかす（持ち主が見つからなければぼかす）。
// それ以外は hide のとおり。regions は同じ状態の regions（評価の採点でも同じ判定を使う）
export function guardHidden(regions, r) {
  if (r.kind !== 'guard' || !r.ownerIds?.length) return r.hide;
  const owners = regions.filter((o) => o.kind === 'person' && r.ownerIds.includes(o.id));
  return owners.length === 0 || owners.some((o) => o.hide);
}

// 利用者がぼかすにしたもの（利用者の［ぼかす］。ぼかさない範囲より強い。blur.js の優先の順）:
//   囲んでぼかした範囲・ぼかしの四角を動かした範囲（kind 'added'）、設定画面で見分けに使えずぼかすにした人
//   （hide かつ touched。以前はタップ・顔の確認シートでも）と、その人を持ち主にする安全網（同じ人の頭のはみ出し）。
// 自動でぼかしているだけの人（touched でない）・持ち主の無い安全網は「自動のぼかし」で、ぼかさない範囲の中では外れる。
// 利用者がぼかした人は、ぼかさない範囲に重なってもぼけたままにする（写真NGの人を顔の確認シートやタップでぼかしたのに、
// ぼかさない範囲の中だけ写ってしまわないように。迷ったら隠す。顔の守りの「利用者のぼかすが勝つ」と同じ考え）
const userHidden = (r) => r.kind === 'person' && r.hide && r.touched;
export function userHide(regions, r) {
  if (r.kind === 'added') return true;
  if (r.kind === 'person') return userHidden(r);
  if (r.kind !== 'guard' || !r.ownerIds?.length || !guardHidden(regions, r)) return false;
  return regions.some((o) => r.ownerIds.includes(o.id) && userHidden(o));
}

// ぼかす範囲（くり抜く前。くり抜いた計画は faces.js の facePlan）。安全網は blurH（元の検出の高さ）を、囲んでぼかした範囲は
// area: true（人の四角と別の式。最終レビュー I2）を付けて返す（blur.js がぼかしの強さに使う）。利用者の［ぼかす］には
// user: true を付ける（ぼかさない範囲より強い。blur.js の優先の順）。動かした自動のモザイク（'moved'）は人と同じ式
export function hideRects(state) {
  return state.regions.filter((r) => r.kind !== 'keep' && guardHidden(state.regions, r)).map((r) => hideEntry(state.regions, r));
}

// ぼかす枠 1 つの、ぼかす範囲（hideRects の 1 つ）
export function hideEntry(regions, r) {
  const user = userHide(regions, r) ? { user: true } : {};
  if (r.kind === 'guard') return { ...r.rect, blurH: r.blurH, ...user };
  if (r.kind === 'added') return { ...r.rect, area: true, ...user };
  return user.user ? { ...r.rect, ...user } : r.rect;
}

// ぼかさない範囲（囲んで［ぼかさない］。kind 'keep'）
export function keepRects(state) {
  return state.regions.filter((r) => r.kind === 'keep').map((r) => r.rect);
}

// ---- 囲んだ範囲（kind 'added' = ぼかす範囲、'keep' = ぼかさない範囲）の操作（Task 8b） ----

export const AREA_KINDS = ['added', 'keep'];
export const isArea = (r) => AREA_KINDS.includes(r.kind);

// 範囲の位置・大きさを変える（移動・四隅の丸）。同じなら同じ状態。取り消しで戻せる
export function setAreaRect(state, id, rect) {
  const r = state.regions.find((q) => q.id === id && isArea(q));
  if (!r || rect.w < MIN_DRAG || rect.h < MIN_DRAG) return state;
  if (r.rect.x === rect.x && r.rect.y === rect.y && r.rect.w === rect.w && r.rect.h === rect.h) return state;
  return commit(state, state.regions.map((q) => (q.id === id ? { ...q, rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } } : q)));
}

// ---- ぼかしの四角（Task 9。編集画面で利用者が選んで直す単位） ----
// いまぼけている枠（ぼかす人・実際にぼかす安全網・囲んでぼかした範囲）と、人の四角の無い顔を隠す範囲（顔の守りの
// 地図の orphans）から作る。ぼかさない人は四角にしない。
// ほぼ同じ人の枠は 1 つにまとめる: 同じ顔の位置で入れ子（nestedSame）か、IoU が BOX_SAME_IOU 以上で顔の付近の
// IoU も SAME_FACE_IOU 以上の人どうし（体の四角がほぼ同じでも、前後に並んだ別の人の顔の高さは違う。fix round 1 I-3）。
// つながりでたどってまとめない: まとまりの中のどの 2 人も顔の付近が SAME_FACE_IOU 以上重なるときだけ足す
// （A と B、B と C が同じでも、A と C の顔が違えば A・B・C を 1 つにしない）。
// 持ち主のいる安全網は、持ち主（ぼかしている人。複数なら id の最も小さい人）のまとまりに入れる（まとまりどうしを
// つながない）。囲んでぼかした範囲・顔を隠す範囲はまとめない（1 つずつ直せるように）。別の人どうしは、少し重なって
// いてもまとめない（外側でくくると間のコートまでぼけるため）。
// 四角の rect は構成する枠の外接矩形（外枠。大きさを変える印はここに出す）。shape は実際にぼける形（Task 12。構成する枠
// それぞれの、くり抜いたかけらと穴の顔の範囲。くり抜いていなければ枠そのもの）で、選ぶ・注視の白い線・消した後の判定に使う。
// くり抜きで形が無くなった（ぼける所が無い）モザイクは並べない。2 割未満でモザイクごと作らなかったまとまりの穴の顔は、
// 顔ごとの顔のモザイク（kind 'face'）にする（下）。
// plan: モザイクの計画（faces.js の facePlan。無ければくり抜きも顔を隠す範囲の四角も無い）。
// 戻り値: [{ id, kind: 'auto' | 'added' | 'face', rect, shape, ids: 構成する枠の id, faceIndex? }]。id は構成する枠の id の最小
// （囲んだ範囲はその id、顔を隠す範囲は −(顔の番号 + 1)）
export const BOX_SAME_IOU = 0.6;
const boxCache = new WeakMap();

// 人の枠（people）を、ほぼ同じ人のまとまりに分ける（上の決まり。blurBoxes と選ぶ画面の残す・外すが同じものを使う）。
// 戻り値: Map（代表の人の id = まとまりの id の最小 → まとまりの枠の配列）
export function personGroups(people) {
  const faceOk = (a, b) => iou(faceRect(a.rect), faceRect(b.rect)) >= SAME_FACE_IOU;
  const same = (a, b) => nestedSame(a, b) || nestedSame(b, a) || (iou(a.rect, b.rect) >= BOX_SAME_IOU && faceOk(a, b));
  const edges = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      if (same(people[i], people[j])) edges.push({ i, j, v: iou(people[i].rect, people[j].rect) });
    }
  }
  edges.sort((a, b) => b.v - a.v || a.i - b.i || a.j - b.j);
  const groupOf = people.map((_, i) => [i]);
  for (const { i, j } of edges) {
    const gi = groupOf[i], gj = groupOf[j];
    if (gi === gj || !gi.every((a) => gj.every((b) => faceOk(people[a], people[b])))) continue;
    for (const k of gj) { gi.push(k); groupOf[k] = gi; }
  }
  const groups = new Map();
  for (const g of new Set(groupOf)) groups.set(Math.min(...g.map((k) => people[k].id)), g.map((k) => people[k]));
  return groups;
}

export function blurBoxes(state, plan = null) {
  const key = plan ?? state.regions;
  const hit = boxCache.get(key);
  if (hit && hit.regions === state.regions) return hit.boxes;
  const regions = state.regions;
  const members = regions.filter((r) => r.kind !== 'keep' && guardHidden(regions, r));
  const people = members.filter((r) => r.kind === 'person');
  const groups = personGroups(people);   // 代表の人の id → まとまりの枠
  const groupOfPerson = new Map();
  for (const [gid, g] of groups) for (const r of g) groupOfPerson.set(r.id, gid);
  const others = [];
  for (const r of members) {
    if (r.kind === 'person') continue;
    const owner = r.kind === 'guard' ? (r.ownerIds ?? []).filter((o) => groupOfPerson.has(o)).sort((a, b) => a - b)[0] : undefined;
    if (owner !== undefined) groups.get(groupOfPerson.get(owner)).push(r);
    else others.push([r]);
  }
  const shapeOf = (r) => {
    const p = plan?.parts?.get(r.id);
    return p ? [...p.pieces, ...p.faces.map((f) => f.rect)] : [r.rect];
  };
  // まとまりの全員が 2 割未満でモザイクごと作らなかった範囲（parts の gone）なら、ぼけるのは穴の顔だけ。その顔を 1 つずつ
  // 顔のモザイク（kind 'face'。外枠は顔の四角）にする（2026-12-09、利用者と合意。「ぼけて見えている所が、直す枠」。外枠が
  // 元の人の四角のままだと、注視の枠と印が見えない人の四角に出て、少し動かすと人の四角の大きさの囲んだモザイクになり、
  // 隣のぼかさない子までぼけた）。消す・動かすは四角なしの顔と同じ（× の印 'faceoff'・顔の四角の大きさの囲んだモザイク）。
  // かけらの残る範囲と同じまとまりの穴の顔は、今までどおりそのまとまりの形の一部
  const goneOnly = (g) => g.every((r) => plan?.parts?.get(r.id)?.gone);
  const all = [...groups.values(), ...others];
  const boxes = all.filter((g) => !goneOnly(g)).map((g) => ({
    id: Math.min(...g.map((r) => r.id)),
    kind: g.length === 1 && g[0].kind === 'added' ? 'added' : 'auto',
    rect: outerRect(g.map((r) => r.rect)),
    shape: g.flatMap(shapeOf),
    ids: g.map((r) => r.id),
  })).filter((b) => b.shape.length).sort((a, b) => a.id - b.id);
  const goneFaces = all.filter(goneOnly).flatMap((g) => g.flatMap((r) => plan.parts.get(r.id).faces));
  for (const o of [...goneFaces, ...(plan?.orphans ?? [])]) {
    const rect = { x: o.rect.x, y: o.rect.y, w: o.rect.w, h: o.rect.h };
    boxes.push({ id: -(o.faceIndex + 1), kind: 'face', rect, shape: [rect], ids: [], faceIndex: o.faceIndex });
  }
  boxCache.set(key, { regions: state.regions, boxes });
  return boxes;
}

function outerRect(rects) {
  const x0 = Math.min(...rects.map((r) => r.x)), y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w)), y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// 点 (x, y) の下の四角の id（実際にぼける形（shape。無ければ外枠）のどれかを pad だけ広げて含むもの。外枠の面積の小さい順。
// くり抜いた所（ぼかさない子の上）のタップで、その子をくり抜いた外枠のモザイクを選ばないように。Task 12）
export function boxesUnder(boxes, x, y, pad = 0) {
  const under = (r) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
  return boxes
    .filter((b) => (b.shape ?? [b.rect]).some(under))
    .sort((a, b) => area(a.rect) - area(b.rect) || a.id - b.id)
    .map((b) => b.id);
}

// 点 (x, y) で選ぶぼかしの四角の id（無ければ null）。点の下の四角のうち、面積のいちばん小さいもの。
// again（直前に選んだのと同じ所をもう一度タップした）で、いま選んでいる currentId が点の下にあり、点の下の四角の並びが
// 直前のタップのとき（prevUnder）と同じなら、その次に大きい四角（いちばん大きい四角の次は、いちばん小さい四角に戻る）。
// 並びが変わった（指の下に別の小さい四角が入った）ときは、いちばん小さい四角（fix round 1 M-3）
export function pickBox(boxes, x, y, { pad = 0, currentId = null, again = false, prevUnder = null } = {}) {
  const under = boxesUnder(boxes, x, y, pad);
  if (!under.length) return null;
  const sameStack = !prevUnder || (prevUnder.length === under.length && prevUnder.every((id, i) => id === under[i]));
  const at = again && sameStack ? under.indexOf(currentId) : -1;
  return at < 0 ? under[0] : under[(at + 1) % under.length];
}

// ---- 注視（Task 10。ぼかしの四角を 1 つずつ見て直す） ----

// 注視で ◀▶ で移る並び: 面積の大きい順（手前の大きい人から）。同じ面積なら id の小さい順。戻り値は id の並び
export function focusOrder(boxes) {
  return [...boxes].sort((a, b) => area(b.rect) - area(a.rect) || a.id - b.id).map((b) => b.id);
}

// ◀（dir = −1）▶（dir = 1）で移る先の id。端の次は反対の端に回る。いまの id が無ければ並びの最初。四角が無ければ null
export function stepFocus(boxes, id, dir) {
  const order = focusOrder(boxes);
  if (!order.length) return null;
  const i = order.indexOf(id);
  if (i < 0) return order[0];
  return order[(i + dir + order.length) % order.length];
}

// ぼかしの四角を消した後に注視する四角。
//   before: 消す前の四角・removedId: 消した四角の id・after: 消した後の四角
//   still: 消した所（人は顔、範囲はその範囲。写真の座標の四角の配列）にまだぼかしが残っているなら、その所。残っていなければ null
//     （残っているかどうかは faces.js の stillBlurred・faceCenterBlurred で決める。体の端に隣の四角がかかるだけでは残っていない）
// 残っていれば、その所にいちばん広くかかっている四角（同じなら小さい四角）を overlap: true で返す。
// 残っていなければ、消す前の並び（focusOrder）で消した四角の次にあたり、消した後もある四角（端の次は最初に回る）。
// それも無ければ消した後の並びの最初。四角が 0 個なら null（ふだんに戻る）
export function focusAfterRemove(before, removedId, after, still = null) {
  if (!after.length) return null;
  if (still?.length) {
    let best = null, bestHit = 0;
    for (const b of after) {
      const hit = still.reduce((s, r) => s + overlapArea(b.rect, r), 0);
      if (hit <= 0) continue;
      if (!best || hit > bestHit || (hit === bestHit && (area(b.rect) < area(best.rect) || (area(b.rect) === area(best.rect) && b.id < best.id)))) { best = b; bestHit = hit; }
    }
    if (best) return { id: best.id, overlap: true };
  }
  const order = focusOrder(before);
  const ids = new Set(after.map((b) => b.id));
  const at = order.indexOf(removedId);
  for (let k = 1; at >= 0 && k < order.length; k++) {
    const id = order[(at + k) % order.length];
    if (ids.has(id)) return { id, overlap: false };
  }
  return { id: focusOrder(after)[0], overlap: false };
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// ［＋ ぼかしを足す］で足す四角: 見えている範囲（写真の座標。拡大中はその見えている所）の中央に、見えている幅の
// ADD_WIDTH・縦横比 1:ADD_ASPECT の縦長（人 1 人くらい）。見えている高さに収まらなければ、縦横比のまま縮める
export const ADD_WIDTH = 1 / 5;
export const ADD_ASPECT = 2.4;
export function addRectIn(visible) {
  let w = visible.w * ADD_WIDTH, h = w * ADD_ASPECT;
  if (h > visible.h) { h = visible.h; w = h / ADD_ASPECT; }
  return { x: visible.x + (visible.w - w) / 2, y: visible.y + (visible.h - h) / 2, w, h };
}

// 四角を消したときの枠: 人はぼかさない（利用者が触った）にし、removed の印を付ける（× で消した人は、ほかの自動の
// モザイクをくり抜かない。消したモザイクの範囲だけが見えるように。Task 12）。囲んでぼかした範囲・動かした自動の
// モザイクは消す。安全網は、持ち主のうちぼかしたままの人がいなければ消す（ほかのまとまりの持ち主がぼかしているなら、
// その人の頭のはみ出しとして残す）
function removeMembers(regions, ids) {
  const own = (r) => { const { linkedBy, prev, ...rest } = r; return rest; };
  const next = regions
    .filter((r) => !(ids.has(r.id) && (r.kind === 'added' || r.kind === 'moved')))
    .map((r) => (ids.has(r.id) && r.kind === 'person' ? { ...own(r), hide: false, touched: true, removed: true } : r));
  const hidden = new Set(next.filter((r) => r.kind === 'person' && r.hide).map((r) => r.id));
  return next.filter((r) => !(ids.has(r.id) && r.kind === 'guard' && !(r.ownerIds ?? []).some((o) => hidden.has(o))));
}

// 顔を隠す範囲の × の印（kind 'faceoff'）。その顔は、利用者が × で消したときだけ隠さなくなる（faces.js の facePlan）
function faceOff(state, box) {
  return {
    id: state.nextId, kind: 'faceoff', faceIndex: box.faceIndex, rect: box.rect, hide: false, touched: true, small: false,
    teamScore: null, torsoSig: null, bodySig: null, mark: null, vivid: 0,
  };
}

// ぼかしの四角の ×: まとまりの全員をぼかさないにし、安全網・囲んでぼかした範囲は消す。顔を隠す範囲は、その顔の × の
// 印を足す（どれも取り消し 1 回で戻る）。その人たちの枠ではぼけなくなる（ほかの四角が重なっている所はぼけたまま）。
// plan: 顔の守りの地図（顔を隠す範囲の四角を探すため。blurBoxes と同じ）。無い id なら同じ状態
export function removeBox(state, boxId, plan = null) {
  const box = blurBoxes(state, plan).find((b) => b.id === boxId);
  if (!box) return state;
  if (box.kind === 'face') return commit(state, [...state.regions, faceOff(state, box)], state.nextId + 1);
  return commit(state, removeMembers(state.regions, new Set(box.ids)));
}

// ぼかしの四角を rect（新しい外枠）へ動かした・大きさを変えた後の種類（Task 12c。moveBox と、動かしている間の白い線
// （ui/editor.js の dragShape）が同じ決まりを使う）。
//   'added'（くり抜かない）: 囲んでぼかした範囲・顔を隠す範囲。まとまりに利用者がぼかすにした人（hide かつ touched）か
//     その人の安全網（userHide）がいる自動のモザイク（写真 NG の子を広げて体が見えないように。I-1）。くり抜くと
//     かけらが 1 つも残らない（元の外枠の面積の MIN_PIECE 未満しか残らない）自動のモザイク（利用者がわざとそこへ置いた
//     とみなす。I-2）
//   'moved'（自動のモザイクのまま、外枠からくり抜き直す）: それ以外の自動のモザイク
// plan: モザイクの計画（くり抜く人の形 plan.cutters を使う。無ければくり抜かない）
export function moveKind(state, box, rect, plan = null) {
  if (box.kind !== 'auto') return 'added';
  const regions = state.regions;
  if (box.ids.some((id) => { const r = regions.find((q) => q.id === id); return r && userHide(regions, r); })) return 'added';
  const { pieces, cut } = cutRect(rect, (plan?.cutters ?? []).flatMap((k) => k.shape));
  return cut && !pieces.length ? 'added' : 'moved';
}

// ぼかしの四角を動かす・大きさを変える（rect は新しい外枠）。
//   囲んでぼかした範囲（'added'）: その範囲の位置・大きさを変える（setAreaRect。id はそのまま。くり抜かない）
//   自動のモザイク: × と同じに扱い（人は removed）、新しい外枠の範囲を 1 つ足す（id は戻り値の nextId − 1）。種類は moveKind:
//     'moved' は自動のモザイクのままで、くり抜きは外枠から毎回作り直す（ぼかさない子より大きくすると「回」の形。Task 12）。
//     利用者がぼかすにした人を含む・くり抜くとほとんど消えるときは 'added'（くり抜かない。Task 12c）。
//     すでに 'moved' 1 つだけのモザイクは、その範囲の位置・大きさを変える（id はそのまま。ほとんど消えるなら 'added' にする）
//   顔を隠す範囲: その顔の × の印を足し、新しい位置・大きさの囲んでぼかした範囲を足す（顔を隠す範囲はくり抜かないので、
//     動かした後もくり抜かない）
// どれも取り消し 1 回で戻る。同じ形・小さすぎる・無い id なら同じ状態
export function moveBox(state, boxId, rect, plan = null) {
  const box = blurBoxes(state, plan).find((b) => b.id === boxId);
  if (!box || rect.w < MIN_DRAG || rect.h < MIN_DRAG) return state;
  if (box.kind === 'added') return setAreaRect(state, boxId, rect);
  const b = box.rect;
  if (b.x === rect.x && b.y === rect.y && b.w === rect.w && b.h === rect.h) return state;
  const r = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  const kind = moveKind(state, box, r, plan);
  if (box.kind === 'auto' && box.ids.length === 1) {
    const only = state.regions.find((q) => q.id === box.ids[0]);
    if (only?.kind === 'moved') return commit(state, state.regions.map((q) => (q.id === only.id ? { ...q, kind, rect: r } : q)));
  }
  let regions, nextId = state.nextId;
  if (box.kind === 'face') {
    regions = [...state.regions, faceOff(state, box)];
    nextId++;
  } else {
    regions = removeMembers(state.regions, new Set(box.ids));
  }
  const region = {
    id: nextId, kind, rect: r, hide: true, touched: false, small: false,
    teamScore: null, torsoSig: null, bodySig: null, mark: null, vivid: 0,
  };
  return commit(state, [...regions, region], nextId + 1);
}
