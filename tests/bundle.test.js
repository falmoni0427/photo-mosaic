import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleSize, BUNDLE_LIMIT } from '../tools/bundle.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('同梱物（ライブラリ・wasm・人と顔のモデル）の合計は上限 20.5MB 以下', async () => {
  const { total, files } = await bundleSize(root);
  assert.ok(files['models/blaze_face_short_range.tflite'] > 0, '顔検出のモデルがある');
  assert.ok(total <= BUNDLE_LIMIT, `合計 ${total} バイト`);
});

// tools/vendor.mjs はコピーしてから書き換えるので、途中で止まると書き換え前の bundle が残る。同梱している bundle が
// 利用ログを送らない形になっていることを確かめる（最終レビュー M6）
test('同梱の vision_bundle.mjs は利用ログの送信を止めてあり、外部の URL を持たない', async () => {
  const bundle = await readFile(join(root, 'vendor/mediapipe/vision_bundle.mjs'), 'utf8');
  assert.equal(bundle.split('this.error=Error("photo-mosaic: usage logging disabled")').length - 1, 1, '送信の部品を「送信失敗済み」にした印がちょうど 1 つ');
  assert.ok(!bundle.includes('setInterval(()=>{this.flush()},6e4)'), '60 秒ごとの送信が残っていない');
  assert.ok(!bundle.includes('odml.pa.googleapis.com'), '利用ログの送信先が残っていない');
  assert.deepEqual(bundle.match(/https?:\/\/[^"'`\s]*/g) ?? [], [], '通信先になりうる http(s) の URL が無い');
  // wasm の読み込み部品にも googleapis.com への URL が無い（コメントの説明の URL はある）
  const loader = await readFile(join(root, 'vendor/mediapipe/wasm/vision_wasm_internal.js'), 'utf8');
  assert.ok(!/https?:\/\/[^"'`\s]*googleapis\.com/.test(loader), 'wasm の読み込み部品に googleapis.com の URL');
});
