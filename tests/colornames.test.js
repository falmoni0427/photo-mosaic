import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { hueName, HUE_NAMES } from '../js/colornames.js';
import { pickColorName } from '../js/classify.js';

test('色の名前の表: 色相の区切りと、暗い段階の青は紺', () => {
  assert.deepEqual(
    [hueName(5), hueName(30), hueName(60), hueName(85), hueName(160), hueName(220), hueName(220, 'dark'), hueName(270), hueName(320), hueName(350)],
    ['赤', 'オレンジ', '黄色', '黄緑', '緑', '青', '紺', '紫', 'ピンク', '赤'],
  );
  assert.equal(HUE_NAMES.green, '緑');
  // 候補の名前は目印の色相区分の中心から（区分 15〜17 の中心は 160 度）
  assert.equal(pickColorName({ bins: [15, 16, 17], level: 'bright' }), '緑');
  assert.equal(pickColorName({ bins: null, level: null }), null);
});

// 公開するリポジトリに、サンプル写真に結びつく語（写真の番号・カメラの写真名・ユニフォームの色・背番号）を残さない。
// 色の名前の表（js/colornames.js）とこのファイルだけを対象から外す（どちらも一般的な色の名前で、写真に結びつかない）。
// README の「公開する前の確かめ」と同じ検査。git の無い所（リポジトリの外に写したもの）では飛ばす
const PUBLISH_WORDS = '09(1[7-9]|2[056])|IMG_|緑|蛍光|背番号';
const ALLOWED = ['js/colornames.js', 'tests/colornames.test.js'];
test('写真に結びつく語が、色の名前の表のほかに無い（作業ツリーの、git で管理しているファイル）', (t) => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  let out;
  try {
    out = execFileSync('git', ['-C', root, 'grep', '-n', '-E', PUBLISH_WORDS, '--', 'js', 'tests', 'tools', 'dev', 'index.html', 'css', 'README.md',
      ...ALLOWED.map((f) => `:(exclude)${f}`)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (e.status === 1) return;   // 見つからない（git grep は 1 を返す）
    t.skip(`git grep を使えない: ${e.message.split('\n')[0]}`);
    return;
  }
  assert.fail(`写真に結びつく語が残っている:\n${out}`);
});
