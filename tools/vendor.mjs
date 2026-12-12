// MediaPipe Tasks Vision とモデルをリポジトリに同梱する（実行時に外部 CDN を読まないため）。
//
// 使い方: node tools/vendor.mjs [[タスク/]モデル名/精度 ...]
//   例: node tools/vendor.mjs efficientdet_lite0/int8 efficientdet_lite2/int8（タスクを省くと object_detector）
//   引数なしなら採用中のモデル（下の MODELS: 人の検出 efficientdet_lite0/int8 と顔の検出
//   face_detector/blaze_face_short_range/float16）を取得し、sha256 が記録と同じかを確かめる。
//   取得元は https://storage.googleapis.com/mediapipe-models/<タスク>/<モデル名>/<精度>/<版>/<モデル名>.tflite。
//   モデルのライセンスはどちらも Apache-2.0（MediaPipe の公式ページが参照するモデルカード:
//   https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0 ・
//   https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range）。
//   帰属表示はライブラリと同じ vendor/mediapipe/LICENSE・NOTICE。
//   最後に同梱物の合計が上限（tools/bundle.mjs の BUNDLE_LIMIT = 20.5MB）以下かを確かめる。
//
// wasm は vision_wasm_internal.{js,wasm} だけをコピーする。FilesetResolver.forVisionTasks(path) は
// 第2引数（useModule）を渡さない限りこの組しか読まない。vision_wasm_module_internal.* も同じ大きさ
// （約 15MB）なので、使わない組まで入れると同梱物の上限（20.5MB）を超える。
//
// vision_bundle.mjs の利用ログ送信を止める（写真も操作も端末の外に出さないため）:
//   MediaPipe は作成したタスクごとに利用ログ（タスクの種類・処理時間など）をため、60 秒ごとと close() のときに
//   https://odml.pa.googleapis.com/v1/log へ POST する。コピーするときに次の 2 か所を書き換える。
//   1. ログを送る部品（コンストラクタで setInterval(..., 6e4) を張るもの）を、作った時点で「送信失敗済み」にする。
//      既存のコードは error が立っていればログをためず、flush でも送らない（ネットワークに触れない）。
//   2. 念のため送信先の URL を data:, に替える（万一送られても外に出ない）。
//   どちらも書き換える箇所がちょうど 1 つ見つからなければ止まる（版が変わったら書き換えを見直すため）。
//   実行時は、ページの Content-Security-Policy（connect-src 'self'）でも外部への通信を止める。
import { copyFile, mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleSize, BUNDLE_LIMIT } from './bundle.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'node_modules/@mediapipe/tasks-vision');
const vendorDir = join(root, 'vendor/mediapipe');
const modelsDir = join(root, 'models');
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models';
// 採用中のモデル: 版と、取得したファイルの sha256（版の中身が変わったら止まる）
const MODELS = {
  'object_detector/efficientdet_lite0/int8': {
    version: 1, file: 'efficientdet_lite0.tflite', sha256: '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb',
  },
  'face_detector/blaze_face_short_range/float16': {
    version: 1, file: 'blaze_face_short_range.tflite', sha256: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
  },
};

const FILES = [
  ['vision_bundle.mjs', 'vision_bundle.mjs'],
  ['LICENSE', 'LICENSE'],
  ['NOTICE', 'NOTICE'],          // Apache-2.0 の帰属表示。実行時には読まない
  ['wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.js'],
  ['wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_internal.wasm'],
];

await mkdir(join(vendorDir, 'wasm'), { recursive: true });
for (const [src, dst] of FILES) {
  await copyFile(join(pkg, src), join(vendorDir, dst));
  console.log('copied', dst, (await stat(join(vendorDir, dst))).size);
}

const TELEMETRY_PATCHES = [
  ['this.h=setInterval(()=>{this.flush()},6e4)', 'this.h=void 0,this.error=Error("photo-mosaic: usage logging disabled")'],
  ['"https://odml.pa.googleapis.com/v1/log"', '"data:,"'],
];
const bundlePath = join(vendorDir, 'vision_bundle.mjs');
let bundle = await readFile(bundlePath, 'utf8');
for (const [from, to] of TELEMETRY_PATCHES) {
  const count = bundle.split(from).length - 1;
  if (count !== 1) throw new Error(`利用ログの書き換え箇所が ${count} 個見つかった（1 個のはず）: ${from}`);
  bundle = bundle.replace(from, to);
}
// type.googleapis.com/... は protobuf の型名で通信先ではないので、https?:// で始まるものだけを調べる
if (/https?:\/\/[^"'`\s]*googleapis\.com/.test(bundle)) throw new Error('vision_bundle.mjs に googleapis.com への URL が残っている');
await writeFile(bundlePath, bundle);
console.log('patched vision_bundle.mjs: usage logging disabled');

const models = process.argv.slice(2).map((s) => (s.split('/').length === 2 ? `object_detector/${s}` : s));
if (models.length === 0) models.push(...Object.keys(MODELS));
await mkdir(modelsDir, { recursive: true });
for (const spec of models) {
  const [task, name, precision] = spec.split('/');
  const adopted = MODELS[spec];
  const url = `${MODEL_BASE}/${task}/${name}/${precision}/${adopted?.version ?? 1}/${name}.tflite`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash('sha256').update(buf).digest('hex');
  if (adopted && sha256 !== adopted.sha256) throw new Error(`${url}: sha256 が記録と違う（${sha256}）`);
  // 精度違いを並べて比べられるよう、採用中の組以外はファイル名に精度を付ける
  const file = adopted ? adopted.file : `${name}_${precision}.tflite`;
  await writeFile(join(modelsDir, file), buf);
  console.log('downloaded', file, buf.length, sha256, url);
}

const size = await bundleSize(root);
console.log('bundle', size.total, 'bytes（上限', BUNDLE_LIMIT, '）');
if (size.total > BUNDLE_LIMIT) throw new Error(`同梱物の合計 ${size.total} バイトが上限 ${BUNDLE_LIMIT} を超える`);
