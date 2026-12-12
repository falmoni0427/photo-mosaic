// 評価の中身（DOM に依存しない。dev/eval.js からも node からも使う）。
// アプリと同じ流れ（選ぶ画面のタップ → ［次へ］の判定 → 服装の記憶）を、正解の点つきの写真で確かめる。
//
// photos: { [name]: { dets, guards, scene, height, workScale, img, previewScale } }
//   dets・guards は analyzePhoto の結果（元の解像度の座標）。img は設定画面と同じ表示用の縮小の画素（render.js の
//   previewImageOf。目印を取るのに使う）、previewScale はその倍率（縮小 ÷ 写真）。
//   guards（ぼかすだけの安全網）はアプリと同じく createState で人の後ろに入れ、採点（smallestIdx）でも
//   ぼかす範囲として数える。タップで人を選ぶ所（tapTarget・pickUse）と記憶元の選び方では kind で除かれる
// expect: { [name]: { own: [[x, y]...], other: [[x, y]...] } }
import { makePick } from '../js/classify.js';
import { keptPersons, guardHidden, toggleRegion, keepInRect, addHide, blurBoxes, pickBox, removeBox, moveBox, distinctKept, keptPeopleCount } from '../js/editor.js';
import { tapTarget, pickAtTap } from '../js/candidates.js';
import { markChosen, stateFromDets, setupTap, litIds, emptySelection, selectionTeam, RULE } from '../js/teamcolor.js';
import { shouldRemember, remember, applyMemory } from '../js/memory.js';
import { scaleRect, rectContains, area, faceRect, rectsOverlap, smallestIndex, centerPx, clampRect } from '../js/geometry.js';
import { hideAlphaMap, sigmaFor, imageScaleOf, FEATHER_RATIO, MIN_FEATHER } from '../js/blur.js';
import { classifyFaces, facePlan, strengthMap, strengthAt, cuttable, VISIBLE_MAX } from '../js/faces.js';
import { tapDecision, CROWD_TARGET_LEVEL } from '../js/viewport.js';

// 評価の窓の大きさ（画素）に掛ける倍率。写真を拡大した組（例: 4032 幅）を評価するときに、正解の点と同じ倍率にする
// （tools/eval.mjs の --scale → dev/eval.js の ?scale）。窓は 1477 幅の写真で決めた値
let evalScale = 1;
export function setEvalScale(k) {
  evalScale = k > 0 ? k : 1;
}
const px = (v) => Math.max(1, Math.round(v * evalScale));

// 採点で、点を含む最小の枠（人・安全網・囲んでぼかした範囲。ぼかさない範囲は除く）の添字。アプリと同じ geometry.js の smallestIndex
export function smallestIdx(regions, x, y, filter = () => true) {
  return smallestIndex(regions, x, y, (r) => r.kind !== 'keep' && filter(r));
}

// 写真の上の 1 本指のタップで切り替わる人の id（無ければ null）。アプリの編集画面（ui/editor.js の onTap）と同じ
// tapDecision を通す。密集で「拡大する」になったら、アプリで利用者がするのと同じく拡大してからもう一度タップする
// （拡大した後は指の大きさを使わないので、radius は拡大の前の判定にだけ効く）
export const TAP_FINGER = 22;   // 指の大きさの半分（ui/editor.js の FINGER。写真の画素として使う）
export function tapPerson(regions, x, y) {
  let d = tapDecision(regions, { x, y }, { radius: px(TAP_FINGER), level: 1 });
  if (d.action === 'zoom') d = tapDecision(regions, { x, y }, { radius: px(TAP_FINGER), level: CROWD_TARGET_LEVEL });
  return d.action === 'toggle' ? d.id : null;
}

// own 合格: 点を含む最小の枠がぼかさない。
//   strict（fix round 1）: さらに、点（顔）がほかのぼかす枠の中にもない（ぼかすが優先なので、顔が実際に見える）
//   ぼかしを消す範囲（exclude）は評価では置かない
// other 合格: 点を含む最小の枠がぼかす（未検出は別に数える）
//   guardNear（修正ラウンド 1）: own の点の周りの窓（OWN_WINDOW 四方）に、実際にぼかす安全網がかかる点の数。
//   点が矩形に入るかだけでは、点のすぐ横の安全網とその縁の帯で顔がぼけるのを見落とすため
// 安全網の「ぼかす」は、持ち主に従う分も含めて guardHidden で決める
export const OWN_WINDOW = 25;
export function scoreRegions(regions, e) {
  const hid = (r) => guardHidden(regions, r);
  const own = { pass: 0, strict: 0, total: e.own.length, undetected: 0, hidden: [], covered: [], guardNear: [] };
  const ow = px(OWN_WINDOW), half = ow / 2;
  for (const [x, y] of e.own) {
    const win = { x: x - half, y: y - half, w: ow, h: ow };
    const near = regions.filter((r) => r.kind === 'guard' && hid(r) && rectsOverlap(r.rect, win));
    if (near.length) own.guardNear.push({ point: [x, y], by: near.map((r) => r.id) });
    const i = smallestIdx(regions, x, y);
    if (i < 0) { own.undetected++; continue; }
    if (hid(regions[i])) {
      own.hidden.push({ point: [x, y], id: regions[i].id, teamScore: regions[i].teamScore, small: regions[i].small });
      continue;
    }
    own.pass++;
    const cover = regions.filter((r) => r.kind !== 'keep' && hid(r) && rectContains(r.rect, x, y));
    if (cover.length) own.covered.push({ point: [x, y], by: cover.map((r) => r.id) });
    else own.strict++;
  }
  const other = { pass: 0, total: e.other.length, undetected: [], kept: [] };
  for (const [x, y] of e.other) {
    const i = smallestIdx(regions, x, y);
    if (i < 0) other.undetected.push([x, y]);
    else if (hid(regions[i])) other.pass++;
    else other.kept.push({ point: [x, y], id: regions[i].id, teamScore: regions[i].teamScore });
  }
  return { own, other };
}

// 設定画面で選べる人の並び。アプリと同じく、チームの色なしで組み立てた編集状態の regions（人の後ろに安全網）。
// tapTarget・pickUse・setupTap は人だけを見る（安全網は kind で除く）
const setupRegions = (p) => stateFromDets(p.dets, null, p.height, p.guards).regions;

// 設定画面のタップ 1 回の目印。アプリ（ui/setup.js の onTap）と同じく、表示用の縮小の画素（dev/eval.js の
// previewImageOf。倍率 previewScale）から、タップした人の region と写真の scene で取る
function tapPick(p, region, x, y) {
  const k = p.previewScale;
  return makePick(p.img, scaleRect(region.rect, k), x * k, y * k, region, p.scene);
}

// アプリの選ぶ画面と同じ流れ（Task 11b fix round 1）: 写真 name で taps（[{ x, y }]）を順に teamcolor.js の setupTap に通す。
// 戻り値 { name, regions, sel, results（タップごとの setupTap の結果）, team（決め方 'mark'。色が無ければ null）,
//   keptIds（明るい人＝［次へ］で残す人）, hiddenIds（外した人） }
export function appTeach(photos, name, taps) {
  const p = photos[name];
  const regions = setupRegions(p);
  let sel = emptySelection();
  const results = [];
  for (const { x, y } of taps) {
    const r = setupTap(regions, p.height, sel, x, y, {
      pickAt: () => pickAtTap(regions, p.img, p.previewScale, p.scene, x, y),
      pickInBox: (q) => tapPick(p, regions[q], x, y),
    });
    sel = r.sel;
    results.push(r);
  }
  return { name, regions, sel, results, team: selectionTeam(sel), keptIds: [...litIds(regions, p.height, sel)], hiddenIds: sel.removed };
}

// ［次へ］の後の全部の写真の状態（アプリの setTeam と同じ: 色で判定し直し、選ぶ画面の写真は明るい人を残し外した人をぼかす）
export function appStates(photos, t) {
  return statesFor(photos, t.team, { name: t.name, pickedIds: t.keptIds, hiddenIds: t.hiddenIds });
}

// 採点（scoreAll）の他人 keep を分ける: タップした人（sel.tapped。指のずれで後ろの人を選んだときなど）の枠に入っている
// other の点は other.tapKept（画面で明るく見えるので利用者が気づいて外す。方針の変更と同じく参考）、色の判定で残した
// ものは other.kept のまま（失敗）
export function splitTapKept(scores, t) {
  const tapped = new Set(t.sel.tapped);
  const out = {};
  for (const [n, s] of Object.entries(scores)) {
    const mine = n === t.name;
    out[n] = { ...s, other: { ...s.other, kept: s.other.kept.filter((k) => !(mine && tapped.has(k.id))), tapKept: mine ? s.other.kept.filter((k) => tapped.has(k.id)) : [] } };
  }
  return out;
}

export function statesFor(photos, team, chosen = null) {
  const states = {};
  for (const [name, p] of Object.entries(photos)) {
    let s = stateFromDets(p.dets, team, p.height, p.guards);
    if (chosen && chosen.name === name) s = markChosen(s, chosen.pickedIds, chosen.hiddenIds ?? []);
    states[name] = s;
  }
  return states;
}

export function scoreAll(states, expect) {
  const out = {};
  for (const name of Object.keys(states)) if (expect[name]) out[name] = scoreRegions(states[name].regions, expect[name]);
  return out;
}

// 相手側の未検出: 点を含む枠（人・安全網）が 1 つも無い相手側の点。どの教え方でもぼかされず、顔の確認シートにも
// 出ない。教え方に関係しないので、チームの色なしの状態で数える（Task 6d。案が 0 の教え方でも数えられるように）
export function otherUndetected(photos, expect) {
  const scores = scoreAll(statesFor(photos, null), expect);
  return Object.entries(scores).flatMap(([name, s]) => s.other.undetected.map((p) => ({ name, point: p })));
}

// own の点の窓（OWN_WINDOW 四方）に、持ち主の無い安全網（教え方によらず常にぼかす）がかかる点。修正ラウンド 1
export function ownNearAlwaysGuard(photos, expect) {
  const out = [];
  for (const [name, s] of Object.entries(statesFor(photos, null))) {
    if (!expect[name]) continue;
    const ow = px(OWN_WINDOW), half = ow / 2;
    for (const [x, y] of expect[name].own) {
      const win = { x: x - half, y: y - half, w: ow, h: ow };
      const by = s.regions.filter((r) => r.kind === 'guard' && !r.ownerIds?.length && rectsOverlap(r.rect, win)).map((r) => r.id);
      if (by.length) out.push({ name, point: [x, y], by });
    }
  }
  return out;
}

// 記憶の行列: sources（[{ name, x, y }]）の 1 人ずつを、編集画面でタップして「ぼかさない」にした場合に、
// 服装の記憶で相手側（expect の other）が自動でぼかさないになる数。既にぼかさないの人はタップされないので覚えない
// faceCheck（Task 6e、修正ラウンド 1 のレビュー I4。Task 12 でくり抜きに）: { photos, team, expect } を渡すと、覚えた後の
// 状態でも、くり抜きで見えるようになった他人の顔（cutLeaks）を数えて、行の cutLeak に入れる
export function memoryMatrix(states, expect, sources, faceCheck = null) {
  const rows = [];
  const names = Object.keys(states);
  for (const src of sources) {
    const s = states[src.name];
    // 写真の上のタップで選ばれる人（アプリと同じ tapDecision）
    const id = tapPerson(s.regions, src.x, src.y);
    if (id === null) { rows.push({ ...src, status: '未検出', leaks: [] }); continue; }
    const region = s.regions.find((r) => r.id === id);
    if (!region.hide) { rows.push({ ...src, status: '既にぼかさない', leaks: [] }); continue; }
    if (!shouldRemember(region)) { rows.push({ ...src, status: '覚えない', leaks: [] }); continue; }
    // タップした人を「ぼかさない」にして覚える（アプリと同じ toggleRegion）
    const tapped = toggleRegion(s, id);
    const memory = remember(new Map(), src.name, region);
    const before = names.map((n) => (n === src.name ? tapped : states[n]));
    const after = applyMemory(before, memory);
    const leaks = [];
    const extraKept = [];
    names.forEach((n, k) => {
      const b = before[k], a = after[k];
      a.regions.forEach((r, j) => { if (!r.hide && b.regions[j].hide) extraKept.push(`${n}#${r.id}`); });
      if (!expect[n]) return;
      for (const [x, y] of expect[n].other) {
        const idx = smallestIdx(a.regions, x, y);
        if (idx >= 0 && !guardHidden(a.regions, a.regions[idx]) && guardHidden(b.regions, b.regions[idx])) leaks.push(`${n}(${x},${y})`);
      }
    });
    const cutLeak = faceCheck
      ? cutLeaks(faceCheck.photos, Object.fromEntries(names.map((n, k) => [n, after[k]])), faceCheck.team, faceCheck.expect)
      : [];
    rows.push({ ...src, status: '覚える', leaks, extraKept, cutLeak });
  }
  return rows;
}

export function keptCount(state) {
  return keptPersons(state).length;
}

// くり抜きで見えるようになった他人の顔（Task 12）。states の写真ごとに、team で顔の色を判定し、アプリと同じ facePlan と、
// くり抜かない同じ計画（opts.cut = false）を比べる。other の点ごとに、点そのもの（強さが VISIBLE_MAX をまたいで下がる）か、
// 狭い窓（OTHER_R。21×21）の見える割合が増えて 1 割以上になったら漏れ。戻り値 ['写真(x,y) 狭い窓 a→b・点 c→d', ...]。
// 計画にくり抜きが無い写真は比べない（同じ計画なので変わらない）。除く点は置かない（アプリの「本人とみなす」決まりを
// 評価に持ち込まない。Task 10 レビュー C1）
export function cutLeaks(photos, states, team, expect) {
  const out = [];
  for (const [name, state] of Object.entries(states)) {
    const p = photos[name], e = expect[name];
    if (!p?.faces || !e) continue;
    const faces = classifyFaces(p.faces, team);
    const plan = facePlan(state, faces, p.W, p.H);
    if (!plan.cutters.length) continue;
    const base = facePlan(state, faces, p.W, p.H, { cut: false });
    for (const l of pointLeaks(plan, base, e.other)) out.push(`${name}${l.text}`);
  }
  return out;
}

// 他人の点ごとの、くり抜き（plan と、くり抜かない base の比べ）で見えるようになったか。くり抜いた範囲（と縁の帯の届く所）に
// 窓がかからない点は、強さが変わらないので数えない（速さのため）
export const CUT_NARROW = 0.1;
function pointLeaks(plan, base, points) {
  const { W, H } = plan;
  const r = px(OTHER_R);
  const reach = cutReach(plan);
  const out = [];
  for (const [x, y] of points) {
    const win = { x: x - r, y: y - r, w: 2 * r + 1, h: 2 * r + 1 };
    if (!reach.some((q) => rectsOverlap(q, win))) continue;
    let n = 0, a = 0, b = 0;
    for (let yy = Math.max(0, Math.round(y) - r); yy <= Math.min(H - 1, Math.round(y) + r); yy++) {
      for (let xx = Math.max(0, Math.round(x) - r); xx <= Math.min(W - 1, Math.round(x) + r); xx++) {
        n++;
        if (strengthAt(base, xx, yy) < VISIBLE_MAX) a++;
        if (strengthAt(plan, xx, yy) < VISIBLE_MAX) b++;
      }
    }
    const na = n ? a / n : 0, nb = n ? b / n : 0;
    const ca = strengthAt(base, Math.round(x), Math.round(y)), cb = strengthAt(plan, Math.round(x), Math.round(y));
    const centerShown = ca >= VISIBLE_MAX && cb < VISIBLE_MAX;
    const narrowShown = nb >= CUT_NARROW && nb > na + 0.001;
    if (centerShown || narrowShown) {
      out.push({ point: [x, y], narrow: [+na.toFixed(3), +nb.toFixed(3)], center: [+ca.toFixed(3), +cb.toFixed(3)], text: `(${x},${y}) 狭い窓 ${na.toFixed(2)}→${nb.toFixed(2)}・点 ${ca.toFixed(2)}→${cb.toFixed(2)}` });
    }
  }
  return out;
}

// くり抜きで強さが変わりうる所: くり抜いた範囲（元の四角）と、くり抜く人の四角を、縁の帯の幅（featherOf）だけ広げたもの
function cutReach(plan) {
  const out = [];
  for (const r of plan.hide) {
    if (!r.src) continue;
    const f = featherOf(r, plan.W) + 1;
    out.push({ x: r.src.x - f, y: r.src.y - f, w: r.src.w + 2 * f, h: r.src.h + 2 * f });
  }
  return out;
}

// 範囲の縁の帯の幅（blur.js の rectBand と同じ式。人の式・blurH）
function featherOf(r, W) {
  return Math.ceil(Math.max(MIN_FEATHER, sigmaFor(r.blurH ?? r.h, imageScaleOf(W)) * FEATHER_RATIO));
}

// 1 つの教え方（同じ写真のタップの並び）を、アプリの選ぶ画面と同じ流れ（appTeach → ［次へ］）で評価する（Task 11b fix round 1。
// 候補の画面はなくしたので、案は 1 つ（tag 'A'・決め方 'mark'）。誰も選べなければ案なし）。
// 他人 keep は、色の判定で残したもの（otherKept・scores の other.kept。失敗）と、タップした人の枠のもの（tapKept。参考）に分ける。
// 色は端末に保存しない（次回に引き継がない）ので、保存して当てた判定（persistKept）はいつも空。
// faceExpect: くり抜きの確かめ（cutLeaks。参考）に使う顔の点（省略時は expect）
export function evaluateTeaching(photos, expect, teach, memorySources, faceExpect = expect) {
  const setupName = teach[0]?.name;
  for (const q of teach) if (q.name !== setupName) throw new Error(`教える点は同じ写真にしてください: ${q.name}`);
  const t = appTeach(photos, setupName, teach);
  const picks = t.team?.picks ?? [];
  const base = {
    setupName, picks, allPicks: picks, pickedIds: t.keptIds, excludedIds: t.hiddenIds, tappedIds: t.sel.tapped,
    reasons: t.results.map((r) => r.result), risky: false, skipped: true,
  };
  if (!t.sel.tapped.length) return { ...base, noTeam: true, candidates: [] };
  const candidates = [t].map(() => {
    const states = appStates(photos, t);
    const scores = splitTapKept(scoreAll(states, expect), t);
    const tapKept = Object.entries(scores).flatMap(([n, s]) => s.other.tapKept.map((k) => `${n}(${k.point})`));
    const otherKept = Object.values(scores).reduce((a, s) => a + s.other.kept.length, 0);
    const own = Object.values(scores).reduce((a, s) => a + s.own.pass, 0);
    const ownStrict = Object.values(scores).reduce((a, s) => a + s.own.strict, 0);
    // own の点の窓に、実際にぼかす安全網がかかる数（ぼかさない own の点だけを数える）
    const ownGuardNear = Object.entries(scores).reduce((a, [n, s]) => a + s.own.guardNear.filter((g) => {
      const st = states[n].regions;
      const i = smallestIdx(st, g.point[0], g.point[1]);
      return i >= 0 && !guardHidden(st, st[i]);
    }).length, 0);
    const matrix = memorySources ? memoryMatrix(states, expect, memorySources, { photos, team: t.team, expect: faceExpect }) : null;
    // くり抜きで他人の顔が見えるようにならないか（Task 12。参考）
    const cutLeak = cutLeaks(photos, states, t.team, faceExpect);
    return {
      tag: 'A', rule: RULE, label: '選ぶ画面', count: keptPeopleCount(states[setupName]), scores, otherKept, tapKept, own, ownStrict, ownGuardNear,
      matrix, persistKept: [], cutLeak, states, team: t.team,
    };
  });
  return { ...base, noTeam: false, candidates };
}

// 指のずれ（fix round 3 → Task 11b fix round 1 でアプリの流れに）: 自チームの顔の点から radius 以内を step おきに押したときと、
// 評価の設定の slips（後ろの人の枠を脚の高さで選んだ例）を、それぞれ 1 回のタップとして appTeach → ［次へ］に通す。
//   leaks: 色の判定で他人を残したタップ（失敗）
//   tapRef: タップした人の枠に他人の点があるタップ（指のずれで後ろの人を選んだ。画面で明るく見えるので気づいて外す。参考）
// 同じ結果になるタップ（写真・残す人・色）は 1 回だけ数える
export function appReach(photos, expect, { radius = 60, step = 8, slips = [] } = {}) {
  let taps = 0, coloured = 0;
  const reasons = {}, done = new Map(), leaks = [], tapRef = [];
  const one = (name, x, y, label) => {
    if (!photos[name] || !expect[name]) return;
    taps++;
    const t = appTeach(photos, name, [{ x, y }]);
    const r = t.results[0];
    reasons[r.result] = (reasons[r.result] ?? 0) + 1;
    if (r.result === 'noperson') return;
    if (r.added) coloured++;
    const q = t.team?.picks[0];
    const key = `${name}|${t.keptIds.join(',')}|${q ? `${q.bins?.join('/') ?? '-'}|${q.level}|${q.darkFrac.toFixed(4)}|${q.sig.map((v) => v.toFixed(4)).join(',')}` : '-'}`;
    if (!done.has(key)) {
      const s = splitTapKept(scoreAll(appStates(photos, t), expect), t);
      done.set(key, {
        colour: Object.entries(s).flatMap(([n, v]) => v.other.kept.map((k) => `${n}(${k.point})`)),
        tap: Object.entries(s).flatMap(([n, v]) => v.other.tapKept.map((k) => `${n}(${k.point})`)),
      });
    }
    const d = done.get(key);
    if (d.colour.length) leaks.push({ name, x, y, label, leaks: d.colour });
    if (d.tap.length) tapRef.push({ name, x, y, label, kept: d.tap });
  };
  for (const s of slips) one(s.name, s.x, s.y, s.label ?? 'slip');
  for (const [name, e] of Object.entries(expect)) {
    for (const [ox, oy] of e.own) {
      for (let dy = -radius; dy <= radius; dy += step) {
        for (let dx = -radius; dx <= radius; dx += step) {
          if (Math.hypot(dx, dy) <= radius) one(name, ox + dx, oy + dy, null);
        }
      }
    }
  }
  return { taps, coloured, reasons, distinct: done.size, leaks, tapRef };
}

// ---------------------------------------------------------------------------
// 1 人タップしたときのチームの見つけ方（Task 11a）。正解の自チームの各人を 1 人ずつ種にして（胴体の点・顔の点）、
//   found / total: 種の写真の自チームのうち、種の人を除いて見つけた数（案 A。点を含む最小の枠がぼかさない）
//   allFound / allTotal: 全部の写真で同じように数えた数（保存したチームの色を別の写真に当てたときの目安）
//   refused: タップで色を足さなかった理由（null なら色を足した。'noperson' 以外は押した人だけ残る）。見つけた数はどちらも数える
//   leaks: 色の判定で他人を残したもの（全部の写真の other の点。失敗）
//   tapRef: タップした人の枠に入っている other の点（参考）
//   cutRef: くり抜きで他人の顔が見えるようになったもの（cutLeaks。Task 12 の方針の変更で参考。失敗にしない）
// アプリの選ぶ画面と同じ流れ（appTeach。Task 11b fix round 1）。method は 'app' だけ

// 種の人の own の点: 顔の点ならその点。胴体の点なら、上（y が胴体の点以下）にある own の点のうち最も近いもの
export function seedOwnPoint(own, x, y) {
  const exact = own.find(([a, b]) => a === x && b === y);
  if (exact) return exact;
  const above = own.filter(([, b]) => b <= y);
  const list = above.length ? above : own;
  return [...list].sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y))[0] ?? null;
}

// points のうち、点を含む最小の枠がぼかさないものの数
function keptPoints(regions, points) {
  let n = 0;
  for (const [x, y] of points) {
    const i = smallestIdx(regions, x, y);
    if (i >= 0 && !guardHidden(regions, regions[i])) n++;
  }
  return n;
}

// 種 1 つを数える。faceExpect はくり抜きの確かめ（cutLeaks。参考）に使う点
export function seedOutcome(photos, expect, faceExpect, seed) {
  const e = expect[seed.name];
  const self = seedOwnPoint(e.own, seed.x, seed.y);
  const rest = e.own.filter((pt) => pt !== self);
  const allRest = Object.entries(expect).flatMap(([n, v]) => (n === seed.name ? rest : v.own));
  const row = { name: seed.name, x: seed.x, y: seed.y, kind: seed.kind, method: 'app', self, total: rest.length, allTotal: allRest.length, found: 0, allFound: 0, refused: null, leaks: [], tapRef: [], cutRef: [], picks: [] };
  const t = appTeach(photos, seed.name, [seed]);
  const r = t.results[0];
  if (r.result === 'noperson') return { ...row, refused: 'noperson' };
  if (!r.added) row.refused = r.result;
  row.picks = (t.team?.picks ?? []).map((q) => ({ bins: q.bins, level: q.level }));
  const states = appStates(photos, t);
  for (const [n, s] of Object.entries(splitTapKept(scoreAll(states, expect), t))) {
    for (const k of s.other.kept) row.leaks.push(`${n}(${k.point})`);
    for (const k of s.other.tapKept) row.tapRef.push(`${n}(${k.point})`);
  }
  row.cutRef = cutLeaks(photos, states, t.team, faceExpect);
  row.found = keptPoints(states[seed.name].regions, rest);
  row.allFound = Object.entries(expect).reduce((a, [n, v]) => a + keptPoints(states[n].regions, n === seed.name ? rest : v.own), 0);
  return row;
}

// seeds: [{ name, x, y, kind: 'shirt' | 'face' }]
export function teamRecall(photos, expect, faceExpect, seeds) {
  return seeds.filter((s) => expect[s.name]).map((s) => seedOutcome(photos, expect, faceExpect, s));
}

// 行のまとめ（方式・種の種類ごと）。recall は断られた種を 0 として数え、recallOk は受け付けた種だけで数える
export function recallSummary(rows) {
  const out = [];
  const keys = [...new Set(rows.map((r) => `${r.method}\t${r.kind}`))];
  for (const key of keys) {
    const [method, kind] = key.split('\t');
    const rs = rows.filter((r) => r.method === method && r.kind === kind);
    const ok = rs.filter((r) => !r.refused);
    const sum = (list, k) => list.reduce((a, r) => a + r[k], 0);
    const reasons = {};
    for (const r of rs) if (r.refused) reasons[r.refused] = (reasons[r.refused] ?? 0) + 1;
    out.push({
      method, kind, seeds: rs.length, refused: rs.length - ok.length, reasons,
      found: sum(rs, 'found'), total: sum(rs, 'total'), foundOk: sum(ok, 'found'), totalOk: sum(ok, 'total'),
      allFound: sum(rs, 'allFound'), allTotal: sum(rs, 'allTotal'),
      leaks: sum(rs.map((r) => ({ n: r.leaks.length })), 'n'),
      tapRef: sum(rs.map((r) => ({ n: r.tapRef?.length ?? 0 })), 'n'),
      cutRef: sum(rs.map((r) => ({ n: r.cutRef?.length ?? 0 })), 'n'),
    });
  }
  return out;
}

// 何人かタップしたときの見つけ方（Task 11b。「モザイクをかけない人を選ぶ画面」と同じ teamcolor.js の setupTap と、［次へ］の
// 後と同じ判定（決め方 'mark'、タップした人は残し、外した人はぼかす））。shirts: { [写真]: 自チームの各人の胴体の点 }。
// 写真ごと・k ごとに、胴体の点の並びの i 番目から順に、押しても明るい人を外さない点だけを k 人タップする（明るい人の
// 枠の中のタップは外すことになるので、利用者は暗い子の見えている所をタップするとみなす。点の数だけの組。足りなければ
// 打てた数まで）。
//   found / total: その写真の自チームのうち、タップした人を除いて残した数
//   colorLeaks: 色の判定で残した他人（全部の写真の other の点）
//   tappedLeaks: タップした人の枠そのものに入っている other の点（参考。自チームと相手が 1 つになった枠など）
export function tapCount(photos, expect, shirts, ks = [1, 2, 3, 5]) {
  const rows = [];
  for (const [name, pts] of Object.entries(shirts)) {
    const p = photos[name], e = expect[name];
    if (!p || !e) continue;
    for (const k of ks) {
      if (pts.length < k) continue;
      for (let i = 0; i < pts.length; i++) {
        const taps = [];
        for (let j = 0; j < pts.length && taps.length < k; j++) {
          const [x, y] = pts[(i + j) % pts.length];
          // 押すと明るい人を外すことになる所（その子がもう明るい・明るい人の枠の中）は押さない
          if (appTeach(photos, name, [...taps, { x, y }]).results.at(-1).result === 'removed') continue;
          taps.push({ x, y });
        }
        const t = appTeach(photos, name, taps);
        const states = appStates(photos, t);
        const self = new Set(taps.map(({ x, y }) => seedOwnPoint(e.own, x, y)));
        const rest = e.own.filter((pt) => !self.has(pt));
        const colorLeaks = [], tappedLeaks = [];
        for (const [n, s] of Object.entries(splitTapKept(scoreAll(states, expect), t))) {
          for (const q of s.other.kept) colorLeaks.push(`${n}(${q.point})`);
          for (const q of s.other.tapKept) tappedLeaks.push(`${n}(${q.point})`);
        }
        rows.push({
          name, k, start: i, taps: taps.length, colors: t.sel.picks.length, found: keptPoints(states[name].regions, rest), total: rest.length,
          colorLeaks, tappedLeaks,
        });
      }
    }
  }
  return rows;
}

// 写真 1 枚の評価用の中身を、ページの外（node）で数え直すために書き出す形にする（Task 11a。tools/eval.mjs の --dump）。
// 画素（img.data）は別にして、ほかは検出のキャッシュと同じ形の文字列にする
export function dumpPhoto(p) {
  const { img, ...rest } = p;
  return { meta: encodeCache({ ...rest, imgW: img.width, imgH: img.height }), data: img.data };
}

export function loadDumpedPhoto(meta, data) {
  const { imgW, imgH, ...rest } = decodeCache(meta);
  return { ...rest, img: { data, width: imgW, height: imgH } };
}

// ---------------------------------------------------------------------------
// モザイクの計画（Task 12。「枠の中は必ずぼける」「自動のモザイクは手前の自チームの子をくり抜く」）。アプリと同じ facePlan・
// strengthMap で、保存される画像のぼかしの強さを画素ごとに求めて数える。比べる元は、同じ状態をくり抜かない計画
// （facePlan の opts.cut = false）。expect は顔の位置の点（--extra の写真は --faces の点）。
// 写真に紐づくタップの点（coach・coach2）と名指しの確かめは、リポジトリ外の評価の設定（tools/eval.mjs の --config）から渡す

export const OWN_R = 12, OTHER_R = 10, OTHER_WIDE_R = 20;   // 点の窓（半径。41×41 は 20。倍率 px() を掛けて使う）
export const SEEN = 0.9;                                     // own が「見える」: 窓の見える割合がこれ以上（tools/eval.mjs も使う）
export const TAP_HIDE_MIN = 0.9;                             // タップでぼかした人の顔の中心の強さの下限
export const KID_BLURRED = 0.1;                              // 子の体の四角のこの割合以上がぼけていれば「体がぼける子」

// 窓（中心 (x, y)、半径 r）の中で、強さが VISIBLE_MAX 未満の画素の割合
export function clearFrac(alpha, W, H, x, y, r) {
  let n = 0, clear = 0;
  for (let yy = Math.max(0, Math.round(y) - r); yy <= Math.min(H - 1, Math.round(y) + r); yy++) {
    for (let xx = Math.max(0, Math.round(x) - r); xx <= Math.min(W - 1, Math.round(x) + r); xx++) { n++; if (alpha[yy * W + xx] < VISIBLE_MAX) clear++; }
  }
  return n ? clear / n : 0;
}

// 四角の中で、強さが VISIBLE_MAX 以上の画素の割合
function blurredFrac(alpha, W, H, r) {
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(W, Math.ceil(r.x + r.w)), y1 = Math.min(H, Math.ceil(r.y + r.h));
  let n = 0, b = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (alpha[y * W + x] >= VISIBLE_MAX) b++; }
  return n ? b / n : 0;
}

// 正解の点で人を残した状態（試作3 の truthState。安全網も入れる）。same = true（正解）: own の点を顔付近（アプリと同じ
// geometry.js の faceRect）に持つ四角をすべて残す（other の点を顔付近の高さに持つ四角は除く）。
// false（1 枠だけ）: own の点ごとに最小の四角 1 つだけ
export function truthState(p, e, same) {
  const s = stateFromDets(p.dets, null, p.height, p.guards);
  const persons = s.regions.filter((r) => r.kind === 'person');
  const keep = new Set();
  for (const [x, y] of e.own) {
    const top = persons.filter((r) => rectContains(faceRect(r.rect), x, y));
    const any = persons.filter((r) => rectContains(r.rect, x, y));
    const best = [...(top.length ? top : any)].sort((a, b) => area(a.rect) - area(b.rect))[0];
    if (best) keep.add(best.id);
    if (same) {
      for (const r of top) {
        const f = faceRect(r.rect);
        if (!e.other.some(([a, b]) => rectContains(r.rect, a, b) && b < f.y + f.h)) keep.add(r.id);
      }
    }
  }
  return { ...s, regions: s.regions.map((r) => (keep.has(r.id) ? { ...r, hide: false, touched: true } : r)) };
}

// 編集画面の操作で、点の下のモザイクを順に消す（アプリと同じ blurBoxes → pickBox → removeBox。Task 12 で監督・コーチの
// 場面をタップの切り替えからこれに変えた。アプリで人をぼかさないにする操作は × だけのため）
function removeAt(state, faces, W, H, taps) {
  let s = state;
  for (const [x, y] of taps) {
    const plan = facePlan(s, faces, W, H);
    const id = pickBox(blurBoxes(s, plan), x, y);
    if (id !== null) s = removeBox(s, id, plan);
  }
  return s;
}

// 囲んだ範囲の判定（Task 8b）: (1)A の状態で、利用者が own の点の人をそれぞれ囲んで［ぼかさない］にし（その人の四角を
// 少し広げた範囲。重なった後ろの人のぼかしも外れる）、その範囲に入った other の点（他人の顔）をそれぞれ囲んで［ぼかす］
// にした状態。アプリと同じ keepInRect・addHide を使う。［ぼかす］の範囲がぼかさない範囲に負けないか（不変 6）を数える
const AREA_PAD = 0.05;
const AREA_FRAC = 0.37;
export function areaState(state, e) {
  let s = state;
  const persons = state.regions.filter((r) => r.kind === 'person');
  const keeps = [];
  for (const [x, y] of e.own) {
    const top = persons.filter((r) => rectContains(faceRect(r.rect), x, y));
    const any = persons.filter((r) => rectContains(r.rect, x, y));
    const best = [...(top.length ? top : any)].sort((a, b) => area(a.rect) - area(b.rect))[0];
    if (!best) continue;
    const b = best.rect, px0 = b.w * AREA_PAD, py0 = b.h * AREA_PAD;
    const rect = { x: b.x - px0, y: b.y - py0, w: b.w + 2 * px0, h: b.h + 2 * py0 };
    keeps.push(rect);
    s = keepInRect(s, rect);
  }
  // 指でなぞった範囲は端が小数になるので、［ぼかす］の範囲も小数にずらす（端の画素まで必ずぼかすかを不変 6 で見るため）
  const r = px(OTHER_WIDE_R + 2) + AREA_FRAC;
  for (const [x, y] of e.other) {
    if (!keeps.some((k) => rectContains(k, x, y))) continue;
    s = addHide(s, { x: x - r + AREA_FRAC / 2, y: y - r + AREA_FRAC / 3, w: 2 * r, h: 2 * r });
  }
  return s;
}

// くり抜いてよい所（評価が独自に決める。アプリの faces.js の値は使わない）: ぼかさない人（× で消した人を除く）の形
// （上 1/4 は中央 1/2 の幅、その下は四角の幅いっぱいで、下端から四角の高さの footH だけ下まで（写真の下端で止める）。
// 設計メモの決まりと、Task 12b の足）と、計画が作らなかったかけら（8% 未満）と、残りが 2 割未満でモザイクごと作らなかった
// 自動のモザイクの元の四角（2026-12-09。見えた所は「くり抜きで見える他人」として参考に数える）を、くり抜いた範囲の縁の帯の幅だけ広げたもの。
// W×H の印（1 = くり抜いてよい）
export const EVAL_KEPT_SHAPE = { headH: 1 / 4, headW: 1 / 2, footH: 0.15 };
function cutAllowed(plan, state) {
  const { W, H } = plan;
  const m = new Uint8Array(W * H);
  let F = 0;
  for (const r of plan.hide) if (r.src) F = Math.max(F, featherOf(r, W) + 1);
  // 残りが少なくてモザイクごと作らなかった自動のモザイク（parts の gone。2026-12-09）は、くり抜きで全部なくなった範囲として扱う
  const gone = [...plan.parts.values()].filter((p) => p.gone).map((p) => p.gone);
  for (const g of gone) F = Math.max(F, featherOf({ h: g.rect.h, blurH: g.blurH }, W) + 1);
  if (!F) return m;
  const mark = (r) => {
    const c = clampRect({ x: Math.floor(r.x - F), y: Math.floor(r.y - F), w: Math.ceil(r.w + 2 * F) + 1, h: Math.ceil(r.h + 2 * F) + 1 }, W, H);
    for (let y = c.y; y < c.y + c.h; y++) m.fill(1, y * W + c.x, y * W + c.x + c.w);
  };
  const { headH, headW, footH } = EVAL_KEPT_SHAPE;
  for (const k of state.regions.filter((r) => r.kind === 'person' && !r.hide && !r.removed)) {
    const b = k.rect;
    const y0 = b.y + b.h * headH, y1 = Math.min(H, b.y + b.h * (1 + footH));
    mark({ x: b.x + (b.w * (1 - headW)) / 2, y: b.y, w: b.w * headW, h: b.h * headH });
    mark({ x: b.x, y: y0, w: b.w, h: Math.max(0, y1 - y0) });
  }
  for (const part of plan.parts.values()) for (const d of part.dropped) mark(d);
  for (const g of gone) mark(g.rect);
  return m;
}

// くり抜きの見直しの値の表（Task 12b。tools/eval.mjs の --cut-sweep。参考で、失敗の判定には使わない）。
// 足の伸ばし（foot）を変えた計画で（深い重なりのしきい値を数えた列は、方針の変更でいつもくり抜くことにしたのでなくした）、
//   kids:   体がぼける子（子の四角の KID_BLURRED 以上がぼける。distinctKept・× で消した子を除く）
//   feet:   足元がぼける子（子の四角の下端から高さの SWEEP_FEET_STRIP の帯（写真の下端で止める）の KID_BLURRED 以上がぼける）
//   others: くり抜きで見える他人（other の点が、くり抜く人の四角の中にあり、その点の顔が見えるようになる（pointLeaks）か、
//           その点を顔付近に持つ自動のモザイクの最小の四角（無ければ点を含む最小のもの）の CUT_BODY 以上が、くり抜かない計画で
//           ぼけていて見えるようになるもの）。[x, y] の並び
//   faceLeak: pointLeaks の数（other の点すべて）
//   own:    own の点の窓（OWN_R）の見える割合（名指しの重複枠を引くため）
// 画素は四角ごとに 1 辺 SWEEP_STEPS ほどの格子で数える（速さのため）
export const SWEEP_FOOT = [0, 0.05, 0.08, 0.1, 0.12, 0.15, 0.2];
const SWEEP_FEET_STRIP = 0.15;
const SWEEP_STEPS = 40;
const CUT_BODY = 0.1;
function sampleFrac(W, H, r, test) {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(W, r.x + r.w), y1 = Math.min(H, r.y + r.h);
  if (x1 <= x0 || y1 <= y0) return { n: 0, frac: 0 };
  const step = Math.max(1, Math.min(x1 - x0, y1 - y0) / SWEEP_STEPS);
  let n = 0, k = 0;
  for (let y = y0 + step / 2; y < y1; y += step) {
    for (let x = x0 + step / 2; x < x1; x += step) { n++; if (test(Math.floor(x), Math.floor(y))) k++; }
  }
  return { n, frac: n ? k / n : 0 };
}
function cutSweep(p, e, state, faces, base, now) {
  const { W, H } = p;
  const regions = state.regions;
  const kids = distinctKept(state).filter((k) => !k.removed);
  const auto = regions.filter((r) => cuttable(regions, r));
  const cutterRects = regions.filter((r) => r.kind === 'person' && !r.hide && !r.removed).map((r) => r.rect);
  const smallest = (list) => [...list].sort((a, b) => area(a.rect) - area(b.rect))[0] ?? null;
  const owners = (e?.other ?? []).map(([x, y]) => {
    if (!cutterRects.some((k) => rectContains(k, x, y))) return null;
    return smallest(auto.filter((r) => rectContains(faceRect(r.rect), x, y))) ?? smallest(auto.filter((r) => rectContains(r.rect, x, y)));
  });
  const ownR = px(OWN_R);
  const measure = (opts) => {
    const plan = facePlan(state, faces, W, H, opts);
    const seen = (x, y) => strengthAt(plan, x, y) < VISIBLE_MAX;
    const blurredNow = (x, y) => now[y * W + x] >= VISIBLE_MAX;
    const feetOf = (r) => {
      const y = r.y + r.h;
      return { x: r.x, y, w: r.w, h: Math.min(H, y + r.h * SWEEP_FEET_STRIP) - y };
    };
    const leaks = e ? pointLeaks(plan, base, e.other) : [];
    const others = [];
    (e?.other ?? []).forEach(([x, y], i) => {
      if (!cutterRects.some((k) => rectContains(k, x, y))) return;
      const face = leaks.some((l) => l.point[0] === x && l.point[1] === y);
      const body = owners[i] && sampleFrac(W, H, owners[i].rect, (xx, yy) => blurredNow(xx, yy) && seen(xx, yy)).frac >= CUT_BODY;
      if (face || body) others.push([x, y]);
    });
    const feetBlurred = kids.filter((k) => { const s = sampleFrac(W, H, feetOf(k.rect), (x, y) => !seen(x, y)); return s.n > 0 && s.frac > KID_BLURRED; });
    return {
      kids: kids.filter((k) => sampleFrac(W, H, k.rect, (x, y) => !seen(x, y)).frac > KID_BLURRED).length,
      feet: feetBlurred.length,
      feetRects: feetBlurred.map((k) => [k.rect.x, k.rect.y, k.rect.w, k.rect.h].map(Math.round)),
      others,
      faceLeak: leaks.length,
      own: (e?.own ?? []).map(([x, y]) => +sampleFrac(W, H, { x: Math.round(x) - ownR, y: Math.round(y) - ownR, w: 2 * ownR + 1, h: 2 * ownR + 1 }, seen).frac.toFixed(2)),
    };
  };
  return { foot: SWEEP_FOOT.map((f) => ({ v: f, ...measure({ foot: f }) })) };
}

// 顔の判定の 1 つ（写真 p・状態 state）を数える。戻り値は JSON にできる数と、計画（画像用）
//   cutLeak: くり抜きで見えるようになった他人の顔（other の点。pointLeaks）。参考（Task 12b の方針の変更で失敗にしない。
//            見えた相手は利用者が囲んで隠す）
//   invCut:  自動のモザイクは、くり抜いてよい所（cutAllowed）以外を隠す。くり抜かない計画でぼけていて、くり抜いた計画で
//            見える画素のうち、くり抜いてよい所の外のものの数。0 でなければ失敗
//   inv4:    くり抜かない計画で見えている own が見えなくならない
//   tapHide（不変 5）: ぼかさない人を 1 人ずつタップでぼかしたとき、その人の頭の位置の顔の中心の強さが 0.9 以上
//   inv6:    利用者の［ぼかす］の範囲の中は、ぼかさない範囲・くり抜きがあっても必ず強さ 1
//   kids:    子（distinctKept）の体の四角の KID_BLURRED 以上がぼける数（くり抜かない計画 → くり抜いた計画。参考）
//   sweep:   sweep が true のとき、cutSweep の表（Task 12b。参考）
export function faceScenario(p, e, state, faces, sweep = false) {
  const { W, H } = p;
  const plan = facePlan(state, faces, W, H);
  const base = facePlan(state, faces, W, H, { cut: false });
  const now = strengthMap(base);
  const nw = strengthMap(plan);
  const sweepOut = sweep ? cutSweep(p, e, state, faces, base, now) : undefined;
  const cutLeak = e && plan.cutters.length ? pointLeaks(plan, base, e.other).map(({ text, ...v }) => v) : [];
  const allowed = cutAllowed(plan, state);
  let invCut = 0;
  const invCutAt = [];
  for (let i = 0; i < W * H; i++) {
    if (now[i] >= VISIBLE_MAX && nw[i] < VISIBLE_MAX && !allowed[i]) {
      invCut++;
      if (invCutAt.length < 5) invCutAt.push([i % W, Math.floor(i / W)]);
    }
  }
  const ownR = px(OWN_R), otherR = px(OTHER_R);
  const score = e ? {
    own: e.own.map(([x, y]) => ({ now: clearFrac(now, W, H, x, y, ownR), nw: clearFrac(nw, W, H, x, y, ownR) })),
    other: e.other.map(([x, y]) => ({ now: clearFrac(now, W, H, x, y, otherR), nw: clearFrac(nw, W, H, x, y, otherR) })),
  } : null;
  const inv4 = [];
  if (e) {
    e.own.forEach((pt, i) => {
      const o = score.own[i];
      if (o.now >= SEEN && o.nw < SEEN) inv4.push({ point: pt, now: o.now, nw: o.nw });
    });
  }
  // 不変条件 5（修正ラウンド 1、レビュー C1）: ぼかさない人を 1 人ずつ写真の上のタップ（toggleRegion）でぼかしたとき、
  // その人の四角の頭の位置にある顔の中心の強さが TAP_HIDE_MIN 以上（その人の四角のぼかしが顔に届かない所は、
  // くり抜かない計画の強さ以上）。利用者がぼかすにした人はくり抜かないことを確かめる
  const tapHide = { checked: 0, bad: [] };
  for (const r of state.regions.filter((q) => q.kind === 'person' && !q.hide)) {
    const s2 = toggleRegion(state, r.id);
    const p2 = facePlan(s2, faces, W, H);
    const b2 = facePlan(s2, faces, W, H, { cut: false });
    faces.forEach((f, i) => {
      if (!p2.roles[i].cands.includes(r.id)) return;
      const { x: cx, y: cy } = centerPx(f.rect);
      const str = strengthAt(p2, cx, cy), b = strengthAt(b2, cx, cy);
      tapHide.checked++;
      if (str < Math.min(TAP_HIDE_MIN, b) - 1e-6) tapHide.bad.push({ id: r.id, c: [cx, cy], str: +str.toFixed(3), base: +b.toFixed(3) });
    });
  }
  // 不変条件 6（Task 8b）: 利用者の［ぼかす］の範囲（囲んでぼかした範囲）の中は、保存される画像で必ず強さ 1
  const inv6 = [];
  for (const r of state.regions.filter((q) => q.kind === 'added')) {
    const x0 = Math.max(0, Math.floor(r.rect.x)), y0 = Math.max(0, Math.floor(r.rect.y));
    const x1 = Math.min(W, Math.ceil(r.rect.x + r.rect.w)), y1 = Math.min(H, Math.ceil(r.rect.y + r.rect.h));
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (nw[y * W + x] < 1 - 1e-6) n++;
    if (n) inv6.push({ id: r.id, rect: [x0, y0, x1 - x0, y1 - y0], pixels: n });
  }
  // 体がぼける子: 子の四角で数える（試算と同じ）と、子の形（上 1/4 は中央 1/2、その下は全幅。頭の横は決まりでぼけたまま）で数える
  const kidsList = distinctKept(state).filter((k) => !k.removed);
  const { headH, headW } = EVAL_KEPT_SHAPE;
  const shapeFrac = (a, b) => {
    const parts = [
      { x: b.x + (b.w * (1 - headW)) / 2, y: b.y, w: b.w * headW, h: b.h * headH },
      { x: b.x, y: b.y + b.h * headH, w: b.w, h: b.h * (1 - headH) },
    ];
    const ar = parts.map((q) => q.w * q.h);
    return parts.reduce((s, q, i) => s + blurredFrac(a, W, H, q) * ar[i], 0) / (ar[0] + ar[1]);
  };
  const kids = {
    total: kidsList.length,
    now: kidsList.filter((k) => blurredFrac(now, W, H, k.rect) > KID_BLURRED).length,
    nw: kidsList.filter((k) => blurredFrac(nw, W, H, k.rect) > KID_BLURRED).length,
    shapeNow: kidsList.filter((k) => shapeFrac(now, k.rect) > KID_BLURRED).length,
    shapeNew: kidsList.filter((k) => shapeFrac(nw, k.rect) > KID_BLURRED).length,
  };
  const parts = [...plan.parts.values()];
  return {
    result: {
      tapHide, inv6, inv4, invCut, invCutAt, cutLeak, kids, ...(sweepOut ? { sweep: sweepOut } : {}),
      areas: state.regions.filter((q) => q.kind === 'added' || q.kind === 'keep').length,
      kept: state.regions.filter((r) => r.kind === 'person' && !r.hide).length,
      cutters: plan.cutters.length,
      cut: parts.length,
      pieces: parts.reduce((a, q) => a + q.pieces.length, 0),
      dropped: parts.reduce((a, q) => a + q.dropped.length, 0),
      droppedArea: Math.round(parts.reduce((a, q) => a + q.dropped.reduce((s, d) => s + area(d), 0), 0)),
      holeFaces: plan.roles.map((r, i) => (r.hole !== null ? i : -1)).filter((i) => i >= 0),
      orphan: plan.roles.map((r, i) => (r.orphan ? i : -1)).filter((i) => i >= 0),
      score,
    },
    plan,
  };
}

// × と外枠の変更の判定（Task 9 fix round 1・Task 12）。state（(1)A）で、taps（監督・コーチのタップの点）の下のいちばん
// 小さいモザイクと、2 人以上の枠をまとめたモザイクの最初の 1 つを、アプリと同じ removeBox で消す。外枠を上下左右に
// 1 割ずつ広げる（アプリと同じ moveBox。くり抜きは作り直す）のも確かめる。
//   leaks: 消した・広げた後に新しく見えるようになった画素のうち、消したモザイクがぼかしていた所（footprint: そのモザイクの
//          かけら・穴の顔の範囲と縁の帯。blur.js と同じ形）の外のもの（写真全体で数える。「消したモザイクの範囲だけが見える」）。
//          1 画素でもあれば失敗。本人の点を除く決まりは置かない
//   inside: 消したモザイクの中で見えるようになった他人の点（利用者が消したので許す。参考）
//   spans: まとめた四角（2 人以上）のうち、顔の付近に入る正解の点（own・other）の組が人ごとに食い違う（2 人の
//          正解の人にまたがる）もの
export const GROW = 0.1;
export function boxRemoval(p, e, state, faces, taps = []) {
  const { W, H } = p;
  const plan0 = facePlan(state, faces, W, H);
  const boxes = blurBoxes(state, plan0);
  const pts = [...e.own, ...e.other];
  const persons = new Map(state.regions.filter((r) => r.kind === 'person').map((r) => [r.id, r]));
  const ptsOf = (r) => pts.map((pt, i) => (rectContains(faceRect(r.rect), pt[0], pt[1]) ? i : -1)).filter((i) => i >= 0);
  const spans = [];
  const merged = boxes.filter((b) => b.ids.filter((id) => persons.has(id)).length >= 2);
  for (const b of merged) {
    const sets = b.ids.filter((id) => persons.has(id)).map((id) => ptsOf(persons.get(id))).filter((s) => s.length);
    const bad = sets.some((s, i) => sets.some((t, j) => j > i && !s.some((k) => t.includes(k))));
    if (bad) spans.push({ id: b.id, ids: b.ids, rect: [b.rect.x, b.rect.y, b.rect.w, b.rect.h].map(Math.round) });
  }
  const targets = new Map();
  for (const [x, y] of taps) {
    const id = pickBox(boxes, x, y);
    if (id !== null) targets.set(id, `tap(${x},${y})`);
  }
  if (merged.length && !targets.has(merged[0].id)) targets.set(merged[0].id, 'merged');
  const before = strengthMap(plan0);
  const nr = px(OTHER_R);
  const leaks = [], inside = [], checked = [];
  for (const [id, why] of targets) {
    const box = boxes.find((b) => b.id === id);
    // 顔のモザイクは、四角なしの顔（of が −(顔の番号 + 1)）か、作らなかった範囲の穴の顔（face が顔の番号。2026-12-09）
    const mine = (r) => (box.kind === 'face' ? r.of === box.id || r.face === box.faceIndex : box.ids.includes(r.of));
    const footprint = hideAlphaMap(W, H, plan0.hide.filter(mine));
    const g = { x: box.rect.x - box.rect.w * GROW, y: box.rect.y - box.rect.h * GROW, w: box.rect.w * (1 + 2 * GROW), h: box.rect.h * (1 + 2 * GROW) };
    const grown = clampRect(g, W, H);
    for (const [op, s2] of [['×', removeBox(state, id, plan0)], ['広げる', moveBox(state, id, grown, plan0)]]) {
      const after = strengthMap(facePlan(s2, faces, W, H));
      let outside = 0;
      const at = [];
      for (let i = 0; i < W * H; i++) {
        if (before[i] >= VISIBLE_MAX && after[i] < VISIBLE_MAX && footprint[i] <= 0) {
          outside++;
          if (at.length < 5) at.push([i % W, Math.floor(i / W)]);
        }
      }
      checked.push({ id, why, op, members: box.ids.length, rect: [box.rect.x, box.rect.y, box.rect.w, box.rect.h].map(Math.round), outside });
      if (outside) leaks.push({ id, why, op, outside, at });
      for (const [x, y] of e.other) {
        const na = clearFrac(before, W, H, x, y, nr), nb = clearFrac(after, W, H, x, y, nr);
        const ci = Math.round(y) * W + Math.round(x);
        if ((before[ci] >= VISIBLE_MAX && after[ci] < VISIBLE_MAX) || (nb >= 0.1 && nb > na + 0.001)) {
          inside.push({ id, why, op, point: [x, y], narrow: [+na.toFixed(3), +nb.toFixed(3)] });
        }
      }
    }
  }
  return { merged: merged.length, checked, leaks, inside, spans };
}

// 顔の判定をまとめて数える。photos[name]: { dets, guards, faces, W, H, height }。team は (1) の案 A のチームの色、
// autoStates はその案の判定（(1)A。設定画面の写真は、タップした子を markChosen 済み）。判定:
//   truth（正解）・single（1 枠だけ）・auto（(1)A）・areas（囲んだ範囲）、setupName の写真だけ coach（(1)A で
//   taps.coach の点のモザイクを ×）・coach2（taps.coach2）。taps は評価の設定（リポジトリ外）から渡す
// 戻り値 { photos: { [name]: { faces: [...], scen: { [sn]: result }, boxX } }, union: { [name]: { [sn]: { state, plan } } } }
// sweep: true なら truth・single・auto で cutSweep の表も数える（--cut-sweep）
export function evaluateFaces(photos, expect, team, autoStates, setupName, taps = { coach: [], coach2: [] }, sweep = false) {
  const out = { photos: {}, union: {} };
  for (const [name, p] of Object.entries(photos)) {
    if (!p.faces) continue;
    const e = expect[name] ?? null;
    const faces = classifyFaces(p.faces, team);
    const scens = {
      ...(e ? { truth: truthState(p, e, true), single: truthState(p, e, false) } : {}),
      auto: autoStates[name],
      ...(e ? { areas: areaState(autoStates[name], e) } : {}),
    };
    if (name === setupName) {
      scens.coach = removeAt(autoStates[name], faces, p.W, p.H, taps.coach ?? []);
      scens.coach2 = removeAt(autoStates[name], faces, p.W, p.H, taps.coach2 ?? []);
    }
    const U = {};
    out.union[name] = U;
    out.photos[name] = {
      faces: faces.map((f) => {
        const c = centerPx(f.rect);
        return { c: [c.x, c.y], h: Math.round(f.rect.h), score: +f.score.toFixed(2), cls: f.cls };
      }),
      scen: {},
    };
    for (const [sn, state] of Object.entries(scens)) {
      const r = faceScenario(p, e, state, faces, sweep && ['truth', 'single', 'auto'].includes(sn));
      out.photos[name].scen[sn] = r.result;
      U[sn] = { state, plan: r.plan };
    }
    if (e) out.photos[name].boxX = boxRemoval(p, e, autoStates[name], faces, name === setupName ? [...(taps.coach ?? []), ...(taps.coach2 ?? [])] : []);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 検出のキャッシュの形（Task 8e。dev/eval.js が使い、鍵と置き場所は tools/evalcache.mjs）。
// 評価のページが読むファイルを増やすと通信の件数（result.json の network.requests）が変わるので、ここに置く。
// 検出の結果（analyzePhoto の戻り値）を、JSON で失われる値（TypedArray・NaN・±Infinity・-0・undefined）も含めて
// 文字列にし、読み戻したときに元とまったく同じ値になるかを sameValue で確かめる。同じにならない結果は保存しない
// （キャッシュを使った評価と使わない評価で、結果の数字が変わらないようにするため）。

const CACHE_TAG = '__evalcacheTag';
const TYPED = {
  Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array,
};

function encNumber(n) {
  if (Number.isNaN(n)) return { [CACHE_TAG]: 'NaN' };
  if (n === Infinity) return { [CACHE_TAG]: 'Infinity' };
  if (n === -Infinity) return { [CACHE_TAG]: '-Infinity' };
  if (Object.is(n, -0)) return { [CACHE_TAG]: '-0' };
  return n;
}

function enc(v) {
  if (v === undefined) return { [CACHE_TAG]: 'undefined' };
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return encNumber(v);
  if (Array.isArray(v)) return v.map(enc);
  if (ArrayBuffer.isView(v)) {
    const name = v.constructor?.name;
    if (!TYPED[name]) throw new Error(`キャッシュにできない型: ${name}`);
    return { [CACHE_TAG]: 'typed', type: name, data: Array.from(v, encNumber) };
  }
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw new Error(`キャッシュにできない型: ${v.constructor?.name}`);
    if (CACHE_TAG in v) throw new Error(`キャッシュの印と同じ名前のキー: ${CACHE_TAG}`);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]));
  }
  throw new Error(`キャッシュにできない型: ${typeof v}`);
}

function dec(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  if (CACHE_TAG in v) {
    switch (v[CACHE_TAG]) {
      case 'undefined': return undefined;
      case 'NaN': return NaN;
      case 'Infinity': return Infinity;
      case '-Infinity': return -Infinity;
      case '-0': return -0;
      case 'typed': return TYPED[v.type].from(v.data.map(dec));
      default: throw new Error(`知らないキャッシュの印: ${v[CACHE_TAG]}`);
    }
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
}

export const encodeCache = (v) => JSON.stringify(enc(v));
export const decodeCache = (s) => dec(JSON.parse(s));

// 型・キーの並び・数（Object.is）まで同じか
export function sameValue(a, b) {
  if (typeof a !== typeof b) return false;
  if (a === null || b === null || typeof a !== 'object') return Object.is(a, b);
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (ArrayBuffer.isView(a)) return a.length === b.length && Array.from(a).every((x, i) => Object.is(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && sameValue(a[k], b[k]));
}

// 保存してよいときだけ文字列を返す（読み戻して同じにならない・保存できない型があるときは null）
export function encodeIfExact(v) {
  let s;
  try {
    s = encodeCache(v);
  } catch {
    return null;
  }
  return sameValue(decodeCache(s), v) ? s : null;
}
