import test from 'node:test';
import assert from 'node:assert/strict';
import { createWithFallback, runWithFallback } from '../js/fallback.js';

// 作る関数の偽物。fail: 失敗させる delegate の集合（'create' は作るときに、'probe' は試しの検出で、'run' は検出で失敗）
function fakeFactory(fail) {
  const made = [];
  const create = async (delegate) => {
    if (fail[delegate] === 'create') throw new Error(`${delegate} で作れない`);
    const det = {
      delegate, closed: false,
      close() { this.closed = true; },
      detect() {
        if (fail[delegate] === 'probe' || fail[delegate] === 'run') throw new Error(`${delegate} で検出できない`);
        return { detections: [delegate] };
      },
    };
    made.push(det);
    return det;
  };
  return { create, made };
}
const probe = (det) => det.detect();
const quiet = (fn) => async () => {
  const warn = console.warn;
  console.warn = () => {};
  try { await fn(); } finally { console.warn = warn; }
};

// 人の検出（detector.js の loadDetector）と顔の検出（loadFaceDetector）は同じ createWithFallback を通る。
// どちらの使い方でも、GPU の失敗で CPU に作り直すこと
for (const label of ['人の検出器', '顔の検出器']) {
  test(`GPU で作れない・試しの検出で失敗する → CPU で作り直す（${label}）`, quiet(async () => {
    for (const how of ['create', 'probe']) {
      const f = fakeFactory({ GPU: how });
      const r = await createWithFallback(f.create, probe, 'GPU', label);
      assert.equal(r.delegate, 'CPU');
      assert.equal(r.detector.delegate, 'CPU');
      // 試しの検出で失敗した GPU の検出器は閉じる
      if (how === 'probe') assert.equal(f.made[0].closed, true);
    }
    const ok = fakeFactory({});
    assert.equal((await createWithFallback(ok.create, probe, 'GPU', label)).delegate, 'GPU');
  }));
}

test('CPU でも作れなければ例外。初めから CPU なら GPU を試さない', quiet(async () => {
  const f = fakeFactory({ GPU: 'create', CPU: 'probe' });
  await assert.rejects(createWithFallback(f.create, probe, 'GPU', '人の検出器'));
  const c = fakeFactory({ GPU: 'create' });
  const r = await createWithFallback(c.create, probe, 'CPU', '顔の検出器');
  assert.equal(r.delegate, 'CPU');
  assert.deepEqual(c.made.map((d) => d.delegate), ['CPU']);
}));

test('検出の途中で GPU が使えなくなったら、CPU で作り直して同じ検出をやり直す（人・顔の両方の持ち方）', quiet(async () => {
  for (const [key, delegateKey] of [['objectDetector', 'delegate'], ['faceDetector', 'faceDelegate']]) {
    const f = fakeFactory({ GPU: 'run' });
    const holder = { [key]: await f.create('GPU'), [delegateKey]: 'GPU' };
    const gpu = holder[key];
    const out = await runWithFallback(holder, key, delegateKey, f.create, (d) => d.detect().detections, '検出');
    assert.deepEqual(out, ['CPU']);
    assert.equal(holder[delegateKey], 'CPU');
    assert.equal(holder[key].delegate, 'CPU');
    assert.equal(gpu.closed, true);
    // CPU での失敗はそのまま例外
    const g = fakeFactory({ CPU: 'run' });
    const h2 = { [key]: await g.create('CPU'), [delegateKey]: 'CPU' };
    await assert.rejects(runWithFallback(h2, key, delegateKey, g.create, (d) => d.detect().detections, '検出'));
  }
}));
