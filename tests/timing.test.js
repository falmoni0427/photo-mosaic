import test from 'node:test';
import assert from 'node:assert/strict';
import { withTimeout, yieldTask } from '../js/timing.js';
import { EDITOR, detectionFailureMessage } from '../js/ui/copy.js';
import { loadPhoto } from '../js/render.js';

test('制限時間の前に終われば、値や例外をそのまま返す', async () => {
  assert.equal(await withTimeout(async () => 42, 30_000, '読み込み'), 42);
  const failure = new Error('失敗');
  await assert.rejects(withTimeout(() => { throw failure; }, 30_000, '読み込み'), failure);
});

test('終わらない処理は時間切れになり、処理にも知らせる', async () => {
  let signal;
  const work = withTimeout((s) => {
    signal = s;
    return new Promise(() => {});
  }, 5, '読み込み');
  await assert.rejects(work, /読み込みが .* 秒で終わらなかった/);
  assert.equal(signal.aborted, true);
  await assert.rejects(yieldTask(signal), signal.reason);
});

test('写真の読み込みが 30 秒で切れ、遅れて届いた画像は手放す', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = globalThis.createImageBitmap;
  let finishDecode;
  let started;
  const decoding = new Promise((resolve) => { started = resolve; });
  globalThis.createImageBitmap = () => new Promise((resolve) => {
    finishDecode = resolve;
    started();
  });
  try {
    const work = loadPhoto(new Blob([]));
    await decoding;
    const timedOut = assert.rejects(work, /30 秒で終わらなかった/);
    t.mock.timers.tick(30_000);
    await timedOut;
    let closed = false;
    finishDecode({ close: () => { closed = true; } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(closed, true);
  } finally {
    if (original === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = original;
  }
});

test('準備の失敗は、はじめの写真でも人がいないときと文を分ける', () => {
  for (const isEntry of [true, false]) {
    assert.equal(detectionFailureMessage('load', isEntry), EDITOR.failedLoad);
    assert.equal(detectionFailureMessage('none', isEntry), isEntry ? EDITOR.entryFailed : EDITOR.failed);
    assert.equal(detectionFailureMessage('detect', isEntry), isEntry ? EDITOR.entryFailed : EDITOR.failedDetect);
    assert.equal(detectionFailureMessage(null, isEntry), undefined);
  }
});
