// 同梱物（実行時に読み込む MediaPipe のライブラリ・wasm・モデル）の一覧と大きさの上限。
// tools/vendor.mjs（取得したあとに確かめる）と tests/bundle.test.js（リポジトリの中身を確かめる）で使う。
// LICENSE・NOTICE は実行時に読まないので数えない。
import { stat } from 'node:fs/promises';
import { join } from 'node:path';

// 上限 20.5MB（計画書の値。Task 6e で顔検出のモデル 229,746 バイトを足したため 20MB から見直した）
export const BUNDLE_LIMIT = 20_500_000;

export const RUNTIME_FILES = [
  'vendor/mediapipe/vision_bundle.mjs',
  'vendor/mediapipe/wasm/vision_wasm_internal.js',
  'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'models/efficientdet_lite0.tflite',
  'models/blaze_face_short_range.tflite',
];

// root からの RUNTIME_FILES の合計（バイト）と、ファイルごとの大きさ
export async function bundleSize(root) {
  const files = {};
  for (const f of RUNTIME_FILES) files[f] = (await stat(join(root, f))).size;
  return { total: Object.values(files).reduce((a, b) => a + b, 0), files };
}
