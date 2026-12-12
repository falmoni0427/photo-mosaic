import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// 公開した直後に、ブラウザが古いモジュールと新しいモジュールを混ぜて読まないように、index.html の import map で
// js/ のすべてのモジュールに同じ版（?v=）を付ける（最終レビュー M5）。版は CSS の ?v= と同じ
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? jsFiles(join(dir, d.name)) : d.name.endsWith('.js') ? [join(dir, d.name)] : []));
}

test('index.html の import map は js/ のモジュールをすべて同じ版にし、入口と CSS も同じ版（最終レビュー M5）', () => {
  const css = html.match(/href="\.\/css\/app\.css\?v=([^"]+)"/);
  assert.ok(css, 'CSS に版が無い');
  const v = css[1];
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'import map が無い');
  // import map はモジュールの script より前（後に置くと使われない）
  assert.ok(m.index < html.indexOf('<script type="module"'), 'import map が入口の script より後');
  const map = JSON.parse(m[1]).imports;
  assert.ok(html.includes(`<script type="module" src="./js/app.js?v=${v}"></script>`), '入口の app.js に同じ版が無い');
  const files = jsFiles(join(root, 'js')).map((f) => `./${relative(root, f).split('\\').join('/')}`).sort();
  for (const f of files) {
    if (f === './js/app.js') continue;   // 入口は script の src に付ける（import map は src に効かない）
    assert.equal(map[f], `${f}?v=${v}`, `${f} の版`);
  }
  assert.deepEqual(Object.keys(map).sort(), files.filter((f) => f !== './js/app.js'), 'js/ に無いモジュールが import map にある');
});
