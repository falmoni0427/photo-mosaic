import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRemember, remember, pruneMemory, memoryEntries, applyMemory } from '../js/memory.js';
import { createState, toggleRegion, undo } from '../js/editor.js';
import { SIG_BINS, MEMORY } from '../js/classify.js';

// 灰色の私服（無彩色の区分 50）と、はっきりした色のユニフォーム（色相区分 1。合成の値）
const gray = Array.from({ length: SIG_BINS }, (_, i) => (i === 50 ? 1 : 0));
const grayish = Array.from({ length: SIG_BINS }, (_, i) => (i === 50 ? 0.9 : i === 49 ? 0.1 : 0));
const uniform = Array.from({ length: SIG_BINS }, (_, i) => (i === 7 ? 1 : 0));
const P = (over = {}) => ({
  rect: { x: 0, y: 0, w: 50, h: 150 }, decision: 'hide', teamScore: 0.1, vivid: 0,
  bodySig: gray, torsoSig: gray, small: false, ...over,
});

test('私服の人をぼかさないにしたら覚える。小さい人・チームの色に近い人・はっきりした色の人・服の特徴が無い人は覚えない', () => {
  const s = createState([P(), P({ small: true }), P({ teamScore: MEMORY.teamlikeMax + 0.1 }), P({ bodySig: null }),
    P({ teamScore: null }), P({ vivid: MEMORY.vividMax + 0.05 })]);
  const [a, small, team, nosig, nullScore, vivid] = s.regions;
  assert.equal(shouldRemember(a), true);
  assert.equal(shouldRemember(small), false);
  assert.equal(shouldRemember(team), false);
  assert.equal(shouldRemember(nosig), false);
  assert.equal(shouldRemember(nullScore), true);   // チームの色が未設定はユニフォームでないとみなす
  assert.equal(shouldRemember(vivid), false);      // ユニフォームらしいはっきりした色
  assert.equal(shouldRemember({ ...a, hide: false }), false);   // ぼかさない→ぼかすは覚えない
  assert.equal(shouldRemember({ ...a, kind: 'added' }), false);
});

test('覚えた服と全身・胴体とも似た私服の人を、ほかの写真でぼかさない。利用者が切り替えた人・はっきりした色の人は変えない', () => {
  const photo1 = createState([P()]);
  const memory = remember(new Map(), 'p1', photo1.regions[0]);
  assert.deepEqual(memoryEntries(memory).map((m) => [m.body, m.torso]), [[gray, gray]]);
  let photo2 = createState([
    P({ bodySig: grayish, torsoSig: grayish }),     // 似た灰色（0.9）
    P({ bodySig: uniform, torsoSig: uniform }),     // 違う服
    P(),                                             // 利用者が触る
    P({ vivid: 0.3 }),                               // はっきりした色を持つ人
    P({ torsoSig: uniform }),                        // 全身は似ているが胴体が違う
  ]);
  photo2 = toggleRegion(toggleRegion(photo2, 3), 3);
  const [, out2] = applyMemory([photo1, photo2, null], memory);
  assert.deepEqual(out2.regions.map((r) => r.hide), [false, true, true, true, true]);
});

// 無彩色（区分 48〜51）と有彩色（区分 20: 落ち着いた色の私服）を a : (1 - a) で混ぜた服の割合
const mix = (a, achroBin = 50, chromaBin = 20) =>
  Array.from({ length: SIG_BINS }, (_, i) => (i === achroBin ? a : i === chromaBin ? 1 - a : 0));
test('無彩色が主な服は、覚えた側・当てる側のどちらでも基準を厳しくする（黒い服の審判・相手を残さない。Task 6c）', () => {
  const mem = (body, torso = body) => remember(new Map(), 'p1', createState([P({ bodySig: body, torsoSig: torso })]).regions[0]);
  const kept = (memory, body, torso = body) => !applyMemory([createState([P({ bodySig: body, torsoSig: torso })])], memory)[0].regions[0].hide;
  // サンプル写真で見つけた漏れと同じ形: 全身は 0.85 似ているが、胴体は 0.77 しか似ていない黒が主な服 → 当てない
  const black = mix(0.7, 51);
  const blackBody = Array.from({ length: SIG_BINS }, (_, i) => (i === 51 ? 0.7 : i === 20 ? 0.18 : i === 30 ? 0.12 : 0)); // 全身 0.88
  const blackTorso = Array.from({ length: SIG_BINS }, (_, i) => (i === 51 ? 0.7 : i === 20 ? 0.07 : i === 30 ? 0.23 : 0)); // 胴体 0.77
  assert.equal(kept(mem(black), blackBody, blackTorso), false);
  // 胴体も 0.85 以上似ていれば当てる
  assert.equal(kept(mem(black), blackBody, blackBody), true);
  // 有彩色が主な私服どうしは従来どおり 0.7 以上で当てる
  const brown = mix(0.2);
  const brownish = Array.from({ length: SIG_BINS }, (_, i) => (i === 50 ? 0.2 : i === 20 ? 0.55 : i === 24 ? 0.25 : 0)); // 0.75
  assert.equal(kept(mem(brown), brownish), true);
  // 覚えた側が有彩色でも、当てる側が無彩色が主なら厳しい基準（向きで結果が変わらない）
  const light = mix(0.4);   // 無彩色 0.4（基準未満）
  const darkish = Array.from({ length: SIG_BINS }, (_, i) => (i === 50 ? 0.5 : i === 20 ? 0.35 : i === 24 ? 0.15 : 0)); // light と 0.75
  assert.equal(kept(mem(light), darkish), false);
  assert.equal(kept(mem(darkish), light), false);
  // 無彩色 0.45（基準ちょうど）は厳しい基準
  const edge = mix(0.45);
  const near = Array.from({ length: SIG_BINS }, (_, i) => (i === 50 ? 0.45 : i === 20 ? 0.3 : i === 24 ? 0.25 : 0)); // 0.75
  assert.equal(kept(mem(edge), near), false);
  assert.equal(MEMORY.achromaMain, 0.45);
});

test('記憶が空なら状態をそのまま返す。未検出の写真（null）はそのまま', () => {
  const s = createState([P()]);
  const out = applyMemory([s, null], new Map());
  assert.equal(out[0], s);
  assert.equal(out[1], null);
});

test('ぼかすに戻した人・取り消しで戻った人・消えた枠の記憶は外す。他の写真の記憶は残す', () => {
  let s = createState([P(), P()]);
  const before = s.regions[0];
  s = toggleRegion(s, 1);
  let memory = remember(new Map(), 'p1', before);
  memory = remember(memory, 'p2', before);
  assert.equal(pruneMemory(memory, 'p1', s), memory);       // ぼかさないのまま → 変えない
  const undone = undo(s);
  const pruned = pruneMemory(memory, 'p1', undone);
  assert.deepEqual([...pruned.keys()], ['p2:1']);
  const gone = pruneMemory(memory, 'p1', createState([]));
  assert.deepEqual([...gone.keys()], ['p2:1']);
});
