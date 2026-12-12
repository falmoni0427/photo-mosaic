// 1 人タップしたときのチームの見つけ方（Task 11a）の、種の作り方と表の出し方。tools/eval.mjs と tools/eval-team.mjs が使う。
// 数える中身は dev/evalcore.js の teamRecall・recallSummary。
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { recallSummary, loadDumpedPhoto } from '../dev/evalcore.js';

// tools/eval.mjs --dump=<フォルダ> で書き出した写真（検出の結果と表示用の縮小の画素）を読む
export async function loadDump(dir) {
  const info = JSON.parse(await readFile(join(dir, 'dump.json'), 'utf8'));
  const photos = {};
  for (const n of info.names) {
    const buf = await readFile(join(dir, `${n}.rgba`));
    photos[n] = loadDumpedPhoto(await readFile(join(dir, `${n}.json`), 'utf8'), new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.length));
  }
  return { info, photos };
}

// 種: 評価の設定の胴体の点（shirts。自チームの各人の胴体）と、正解の own の点（顔）。どちらも写真の座標
export function teamSeeds(shirts, expect) {
  const seeds = [];
  for (const [name, pts] of Object.entries(shirts)) {
    if (expect[name]) for (const [x, y] of pts) seeds.push({ name, x, y, kind: 'shirt' });
  }
  for (const [name, e] of Object.entries(expect)) for (const [x, y] of e.own) seeds.push({ name, x, y, kind: 'face' });
  return seeds;
}

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%` : '-');

// 表の行（文字列の配列）。label は方式の名前を差し替えるときに使う
export function recallLines(rows, label = (m) => m) {
  const lines = ['   方式・種       種  色を足さなかった（理由）   見つけた（その写真・種を除く） 色を足した種だけ  全部の写真  他人 keep（色）  参考: タップした人の枠の他人・くり抜きで他人の顔'];
  for (const s of recallSummary(rows)) {
    const reasons = Object.entries(s.reasons).map(([k, v]) => `${k} ${v}`).join('・') || '-';
    lines.push(`   ${`${label(s.method)} ${s.kind === 'shirt' ? '胴体' : '顔'}`.padEnd(14)} ${String(s.seeds).padStart(3)}  ${`${s.refused}（${pct(s.refused, s.seeds)}）${reasons}`.padEnd(26)} ${`${s.found}/${s.total}（${pct(s.found, s.total)}）`.padEnd(30)} ${`${s.foundOk}/${s.totalOk}（${pct(s.foundOk, s.totalOk)}）`.padEnd(16)} ${`${s.allFound}/${s.allTotal}`.padEnd(10)} ${String(s.leaks).padEnd(15)} ${s.tapRef}・${s.cutRef}`);
  }
  return lines;
}

// 他人 keep の行（最初の limit 件）
export function leakLines(rows, short = (n) => n, limit = 20) {
  return rows.filter((r) => r.leaks.length).slice(0, limit)
    .map((r) => `   !! ${r.method} ${short(r.name)}(${r.x},${r.y}) ${r.kind}: ${r.leaks.slice(0, 6).join(' ')}${r.leaks.length > 6 ? ` ほか ${r.leaks.length - 6}` : ''}`);
}
