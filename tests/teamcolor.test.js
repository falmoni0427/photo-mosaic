import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchingIds, decideAll, markChosen, litIds, similarPick, setupTap, emptySelection, selectionTeam, sameSelection, RULE,
} from '../js/teamcolor.js';
import { SIG_BINS, MARK_HUE_BINS } from '../js/classify.js';
import { createState, toggleRegion } from '../js/editor.js';

const sig = (weights) => Array.from({ length: SIG_BINS }, (_, i) => weights[i] ?? 0);
const hue = (weights) => Array.from({ length: MARK_HUE_BINS }, (_, i) => weights[i] ?? 0);
const TEAM_A = sig({ 18: 0.7, 48: 0.3 });
const BLACK = sig({ 48: 0.9, 18: 0.1 });
const WHITE = sig({ 51: 0.8, 18: 0.2 });
const teamPick = { sig: TEAM_A, bins: [15, 16, 17], level: 'bright', darkFrac: 0.3 };
const plain = (s) => ({ sig: s, bins: null, level: null, darkFrac: 0 });
const teamMark = { bright: hue({ 16: 0.3 }), dark: hue({ 16: 0.35 }), darkFrac: 0.3 };
const noMark = { bright: hue({}), dark: hue({}), darkFrac: 0.9 };

const person = (torsoSig, mark, over = {}) => ({ rect: { x: 0, y: 0, w: 50, h: 300 }, decision: 'hide', teamScore: null, torsoSig, bodySig: torsoSig, mark, small: false, ...over });
const team = { picks: [teamPick], rule: 'mark' };
// 横に並んだ人（重ならない）。i 番目は x = 100 * i
const row = (...people) => createState(people.map((p, i) => ({ ...p, rect: { x: 100 * i, y: 0, w: 50, h: 300 } })));
// 押した所の胴体（写真の座標）
const torso = (i) => ({ x: 100 * i + 25, y: 100 });
const fixed = (atPoint, inBox = null) => ({ pickAt: () => atPoint, pickInBox: () => inBox });

test('モザイクをかけない人を選ぶ画面: 明るい人は、色で当てはまる人とタップした人から外した人を除いたもの。決め方は mark に固定', () => {
  const { regions } = row(person(TEAM_A, teamMark), person(BLACK, noMark), person(TEAM_A, teamMark));
  const withColour = { picks: [{ id: 1, pick: teamPick }], tapped: [], removed: [] };
  assert.deepEqual(litIds(regions, 1000, emptySelection()), new Set());
  assert.deepEqual(litIds(regions, 1000, withColour), new Set([1, 3]));
  assert.deepEqual(litIds(regions, 1000, { ...withColour, tapped: [2], removed: [3] }), new Set([1, 2]));
  assert.equal(RULE, 'mark');
  assert.deepEqual(selectionTeam(withColour), { picks: [teamPick], rule: 'mark' });
  assert.equal(selectionTeam(emptySelection()), null);
});

test('似た色: 目印は同じ段階で色相の区分が重なれば似ている。目印の無い服は「同じ服」の基準で比べる', () => {
  assert.equal(similarPick({ ...teamPick, bins: [17, 18] }, [teamPick]), true);
  assert.equal(similarPick({ ...teamPick, bins: [20, 21] }, [teamPick]), false);
  assert.equal(similarPick({ ...teamPick, level: 'dark' }, [teamPick]), false);
  assert.equal(similarPick(plain(BLACK), [plain(BLACK)]), true);
  assert.equal(similarPick(plain(WHITE), [plain(BLACK)]), false);
  assert.equal(similarPick(plain(BLACK), [teamPick]), false);
  assert.equal(similarPick(teamPick, []), false);
});

test('タップ: その人を残し、似ていない色だけ足す。明るい人のタップで外し、その人を明るくしていた色も消える。外した人は色で戻らない', () => {
  const { regions } = row(person(TEAM_A, teamMark), person(TEAM_A, teamMark), person(BLACK, noMark), person(TEAM_A, teamMark));
  const calls = [];
  const get = (atPoint, inBox = plain(BLACK)) => ({
    pickAt: (i) => { calls.push(['at', i]); return atPoint; },
    pickInBox: (i) => { calls.push(['box', i]); return inBox; },
  });
  // 何も無い所
  let r = setupTap(regions, 1000, emptySelection(), 400, 100, get({ reason: 'ok', pick: teamPick }));
  assert.equal(r.result, 'noperson');
  assert.deepEqual(r.sel, emptySelection());
  assert.deepEqual(calls, []);
  // 1 人目: 目印の色を足す → 同じ色の 2 人も明るい
  r = setupTap(regions, 1000, emptySelection(), torso(0).x, torso(0).y, get({ reason: 'ok', pick: teamPick }));
  assert.deepEqual([r.result, r.added], ['ok', true]);
  let sel = r.sel;
  assert.deepEqual(litIds(regions, 1000, sel), new Set([1, 2, 4]));
  // 色で明るくなっただけの人（写真 NG の子など）をタップ → その人だけ外す。色は残り、仲間は明るいまま
  r = setupTap(regions, 1000, sel, torso(3).x, torso(3).y, get({ reason: 'ok', pick: teamPick }));
  assert.equal(r.result, 'removed');
  sel = r.sel;
  assert.deepEqual(sel.picks.map((p) => p.id), [1]);
  assert.deepEqual(sel.removed, [4]);
  assert.deepEqual(litIds(regions, 1000, sel), new Set([1, 2]));
  // 黒い服の人: 押した所に目印が無い → 人の四角から（目印なし・重なりなし → 同じ服の色として足す。上限は無い）
  calls.length = 0;
  r = setupTap(regions, 1000, sel, torso(2).x, torso(2).y, get({ reason: 'plain', pick: null }));
  assert.deepEqual([r.result, r.added], ['plain', true]);
  assert.deepEqual(calls, [['at', 2], ['box', 2]]);
  sel = r.sel;
  assert.deepEqual(litIds(regions, 1000, sel), new Set([1, 2, 3]));
  // 外した人をもう一度タップ → 残す。似た色なので色は足さない
  r = setupTap(regions, 1000, sel, torso(3).x, torso(3).y, get({ reason: 'ok', pick: { ...teamPick, bins: [16, 17] } }));
  assert.deepEqual([r.result, r.added], ['ok', false]);
  sel = r.sel;
  assert.equal(sel.picks.length, 2);
  assert.deepEqual(litIds(regions, 1000, sel), new Set([1, 2, 3, 4]));
  // タップした人（色を足した 1 番の人）を外す → その人が足した色も外れ、その色で明るかった 2 番の人も暗くなる。
  // タップして残した人（3・4 番）は残る（間違えて相手をタップしたときに 1 回で戻せる）
  r = setupTap(regions, 1000, sel, torso(0).x, torso(0).y, get({ reason: 'ok', pick: teamPick }));
  assert.equal(r.result, 'removed');
  assert.deepEqual(r.sel.picks.map((p) => p.id), [3]);
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([3, 4]));
});

test('外すとき: 色で明るいだけの写真 NG の子を外しても仲間は明るいまま。タップした人を外すと、その人が足した色だけ消える', () => {
  // 1: タップする子、2〜4: 同じユニフォームの仲間（4 番が写真 NG の子）、5: 別の色の服の人
  const OTHER = sig({ 7: 0.8, 48: 0.2 });
  const otherMark = { bright: hue({ 2: 0.3 }), dark: hue({ 2: 0.35 }), darkFrac: 0.2 };
  const otherPick = { sig: OTHER, bins: [1, 2, 3], level: 'bright', darkFrac: 0.2 };
  const { regions } = row(person(TEAM_A, teamMark), person(TEAM_A, teamMark), person(TEAM_A, teamMark), person(TEAM_A, teamMark), person(OTHER, otherMark));
  let r = setupTap(regions, 1000, emptySelection(), torso(0).x, torso(0).y, fixed({ reason: 'ok', pick: teamPick }));
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2, 3, 4]));
  // 写真 NG の子（色で明るい）を外す → その子だけ暗い。色は消えない
  r = setupTap(regions, 1000, r.sel, torso(3).x, torso(3).y, fixed({ reason: 'ok', pick: teamPick }));
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2, 3]));
  assert.equal(r.sel.picks.length, 1);
  // 別の色の人をタップ（色を足す）→ もう一度タップで外す: その人が足した色だけ消え、チームの色は残る
  r = setupTap(regions, 1000, r.sel, torso(4).x, torso(4).y, fixed({ reason: 'ok', pick: otherPick }));
  assert.deepEqual([r.added, r.sel.picks.length], [true, 2]);
  r = setupTap(regions, 1000, r.sel, torso(4).x, torso(4).y, fixed({ reason: 'ok', pick: otherPick }));
  assert.deepEqual(r.sel.picks.map((p) => p.pick), [teamPick]);
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2, 3]));
});

test('タップ: 肌・床・見分けに使えない（脚の高さ）は、その人を残すが色は足さない', () => {
  const { regions } = row(person(TEAM_A, teamMark), person(TEAM_A, teamMark));
  for (const reason of ['skin', 'floor']) {
    const r = setupTap(regions, 1000, emptySelection(), torso(0).x, 10, { pickAt: () => ({ reason, pick: null }), pickInBox: () => assert.fail('人の四角からは取らない') });
    assert.deepEqual([r.result, r.added, r.sel.tapped, r.sel.picks.length], [reason, false, [1], 0]);
  }
  const leg = setupTap(regions, 1000, emptySelection(), torso(0).x, 250, fixed({ reason: 'ok', pick: { ...teamPick, tapRelY: 0.83 } }));
  assert.deepEqual([leg.result, leg.added, leg.sel.tapped], ['unusable', false, [1]]);
});

test('タップ: 同じ人の入れ子の枠は、残すのも外すのもまとめて（何度押しても外せる）', () => {
  // 1: 外の枠、2: 同じ人の内の枠（顔の位置も同じ）。どちらも色で当てはまる
  const { regions } = createState([
    person(TEAM_A, teamMark, { rect: { x: 0, y: 0, w: 60, h: 300 } }),
    person(TEAM_A, teamMark, { rect: { x: 4, y: 4, w: 52, h: 280 } }),
    person(TEAM_A, teamMark, { rect: { x: 200, y: 0, w: 60, h: 300 } }),
  ]);
  let r = setupTap(regions, 1000, emptySelection(), 30, 100, fixed({ reason: 'ok', pick: teamPick }));
  assert.deepEqual(r.ids.sort(), [1, 2]);
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2, 3]));
  // 3 番の人を外す → 色が消え、まとめて残した 1・2 は明るいまま
  r = setupTap(regions, 1000, r.sel, 230, 100, fixed({ reason: 'ok', pick: teamPick }));
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2]));
  // 内の枠の上を押す → 1・2 をまとめて外す（片方だけ明るく残らない）
  r = setupTap(regions, 1000, r.sel, 30, 100, fixed({ reason: 'ok', pick: teamPick }));
  assert.deepEqual([r.result, r.ids.sort()], ['removed', [1, 2]]);
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set());
  // もう一度押す → まとめて残す
  r = setupTap(regions, 1000, r.sel, 30, 100, fixed({ reason: 'skin', pick: null }));
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set([1, 2]));
});

test('タップ: 押した所に明るい人と暗い人の枠が重なるときは、明るい人を外す（暗い小さい枠を残さない）', () => {
  // 1: 明るい大きい枠の人、2: その中の別の人（顔の位置が違う。暗い）
  const { regions } = createState([
    person(TEAM_A, teamMark, { rect: { x: 0, y: 0, w: 200, h: 300 } }),
    person(BLACK, noMark, { rect: { x: 120, y: 120, w: 60, h: 160 } }),
  ]);
  const sel = { picks: [], tapped: [1], removed: [] };
  assert.deepEqual(litIds(regions, 1000, sel), new Set([1]));
  const r = setupTap(regions, 1000, sel, 150, 160, fixed({ reason: 'plain', pick: null }, plain(BLACK)));
  assert.deepEqual([r.result, r.ids], ['removed', [1]]);
  assert.deepEqual(litIds(regions, 1000, r.sel), new Set());
  // 暗いときに同じ所を押せば、点を含むいちばん小さい枠（2 番の人）を残す（重なった枠の目印なしの服は色にしない）
  const k = setupTap(regions, 1000, r.sel, 150, 160, fixed({ reason: 'plain', pick: null }, plain(BLACK)));
  assert.deepEqual([k.result, k.ids, k.added], ['unusable', [2], false]);
});

test('光らせる人: 小さくなく、チームの色に当てはまる人', () => {
  const s = createState([person(TEAM_A, teamMark), person(TEAM_A, teamMark, { small: true }), person(BLACK, noMark), person(null, null)]);
  assert.deepEqual(matchingIds(s.regions, team, 1000), [1]);
  assert.deepEqual(matchingIds(s.regions, null, 1000), []);
});

test('色を決め直すと、利用者が触っていない人だけ判定し直す。teamScore も更新する', () => {
  let s = createState([person(TEAM_A, teamMark), person(TEAM_A, teamMark), person(BLACK, noMark)]);
  s = toggleRegion(s, 2);   // id 2 の人は利用者が触った（ぼかさない）
  const out = decideAll(s, team, 1000);
  assert.deepEqual(out.regions.map((r) => r.hide), [false, false, true]);
  assert.ok(out.regions[0].teamScore >= 1);
  const none = decideAll(out, null, 1000);
  assert.deepEqual(none.regions.map((r) => r.hide), [true, false, true]);
  assert.equal(none.regions[0].teamScore, null);
});

test('選ぶ画面で明るい人はぼかさない、外した人はぼかす（利用者の操作として扱う）', () => {
  const s = createState([person(TEAM_A, teamMark), person(BLACK, noMark), person(TEAM_A, teamMark, { decision: 'keep' })]);
  const out = markChosen(s, [2], [3]);
  assert.deepEqual(out.regions.map((r) => [r.hide, r.touched]), [[true, false], [false, true], [true, true]]);
  assert.equal(markChosen(out, [2], [3]), out);
});

test('何もタップしていない選び方は、最初から入れた選び方と同じ（めくっただけの写真は下書きにしない）。タップすると違う', () => {
  const pick = { bins: [1], level: 0 };
  // 最初から入れた色（ほかの写真で確認した色。id は null）と、それを写した選び方
  const start = { ...emptySelection(), picks: [{ id: null, pick }] };
  assert.ok(sameSelection(start, { picks: [{ id: null, pick }], tapped: [], removed: [] }));
  assert.ok(sameSelection(emptySelection(), emptySelection()));
  // 人をタップした・外した・色が増えた・色が外れた
  assert.ok(!sameSelection(start, { ...start, tapped: [3] }));
  assert.ok(!sameSelection(start, { ...start, removed: [2] }));
  assert.ok(!sameSelection(start, { ...start, picks: [...start.picks, { id: 4, pick: { bins: [5], level: 1 } }] }));
  assert.ok(!sameSelection(start, emptySelection()));
  // 並びは問わない
  assert.ok(sameSelection({ ...start, tapped: [1, 2] }, { ...start, tapped: [2, 1] }));
});
