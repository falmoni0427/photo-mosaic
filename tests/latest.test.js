import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatest } from '../js/latest.js';

// 時間とタイマーを手で進める。計算は「1 歩 = 時間 5」の generator
function harness() {
  let t = 0;
  const queue = [];
  const started = [], finished = [];
  let done = null;
  const runner = createLatest({
    start: function* (job) {
      started.push(job.name);
      for (let i = 0; i < job.steps; i++) { t += 5; yield; }
      return `絵:${job.name}`;
    },
    finish: (key, value) => { finished.push(value); done = key; },
    isDone: (key) => key === done,
    defer: (fn) => queue.push(fn),
    now: () => t,
    slice: 12,
  });
  const tick = () => { const fn = queue.shift(); if (fn) fn(); return !!fn; };
  const drain = () => { let n = 0; while (tick()) n++; return n; };
  return { runner, tick, drain, started, finished, setDone: (k) => { done = k; } };
}

test('続けて頼まれたら、途中の計算を捨てて最後の状態だけを作る（finish は最後の 1 回だけ）', () => {
  const h = harness();
  assert.equal(h.runner.request('A', { name: 'A', steps: 10 }), false);
  h.tick();                                   // A を少し進める（12 まで: 3 歩）
  assert.deepEqual(h.started, ['A']);
  h.runner.request('B', { name: 'B', steps: 10 });
  h.runner.request('C', { name: 'C', steps: 4 });
  h.drain();
  assert.deepEqual(h.started, ['A', 'C'], 'B は始めない。A の途中は捨てる');
  assert.deepEqual(h.finished, ['絵:C']);
  assert.equal(h.runner.ready(), true);
});

test('出来上がるまでは ready でない。whenReady は出来上がってから解決する', async () => {
  const h = harness();
  h.runner.request('A', { name: 'A', steps: 6 });
  assert.equal(h.runner.ready(), false);
  let resolved = false;
  const p = h.runner.whenReady().then(() => { resolved = true; });
  h.tick();
  await Promise.resolve();
  assert.equal(resolved, false, '途中では解決しない');
  h.drain();
  await p;
  assert.equal(resolved, true);
  assert.deepEqual(h.finished, ['絵:A']);
});

test('出来ている絵に戻ったら（取り消しなど）、作っている途中のものを捨ててすぐ ready', () => {
  const h = harness();
  h.setDone('A');
  assert.equal(h.runner.request('A', { name: 'A', steps: 3 }), true, '出来ていれば何もしない');
  h.runner.request('B', { name: 'B', steps: 10 });
  h.tick();
  assert.equal(h.runner.request('A', { name: 'A', steps: 3 }), true);
  assert.equal(h.runner.ready(), true);
  h.drain();
  assert.deepEqual(h.finished, [], 'B は出来上がらない（捨てた）');
});

test('空いている間の計算（idle）は、頼まれたものが無いときだけ進む', () => {
  const h = harness();
  const log = [];
  h.runner.idle((function* () { for (let i = 0; i < 4; i++) { log.push(`idle${i}`); yield; } })());
  h.runner.request('A', { name: 'A', steps: 2 });
  h.tick();   // 先に予約した idle は操作後の計算に割り込まない
  assert.deepEqual(h.finished, []);
  h.tick();   // 操作後の計算
  assert.deepEqual(log, [], '頼まれたものを先に');
  assert.deepEqual(h.finished, ['絵:A']);
  h.drain();
  assert.deepEqual(log, ['idle0', 'idle1', 'idle2', 'idle3']);
});

test('指で操作している間（canIdle が false）は空いている間の計算を止め、頼まれたものはすぐ作る', () => {
  let t = 0, busy = true, done = null;
  const fast = [], slow = [], log = [];
  const runner = createLatest({
    start: function* (job) { yield; return job; },
    finish: (key) => { done = key; },
    isDone: (key) => key === done,
    defer: (fn) => fast.push(fn),
    later: (fn) => slow.push(fn),
    now: () => t,
    canIdle: () => !busy,
  });
  runner.idle((function* () { for (let i = 0; i < 3; i++) { log.push(i); yield; } })());
  fast.shift()();
  assert.deepEqual(log, [], '操作中は進めない');
  assert.equal(slow.length, 1);
  runner.request('A', 'A');
  while (fast.length) fast.shift()();
  assert.equal(done, 'A', '頼まれたものは待たずに作る');
  assert.deepEqual(log, []);
  busy = false;
  slow.shift()();
  while (fast.length) fast.shift()();
  assert.deepEqual(log, [0, 1, 2]);
});

test('reset で頼まれたもの・途中の計算・空いている間の計算を捨て、待っている人には解決を返す', async () => {
  const h = harness();
  h.runner.request('A', { name: 'A', steps: 10 });
  const p = h.runner.whenReady();
  h.runner.reset();
  await p;
  h.drain();
  assert.deepEqual(h.finished, []);
  assert.equal(h.runner.ready(), true);
});
