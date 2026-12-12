// 評価（tools/eval.mjs）の、人と顔の検出の結果のキャッシュ（node 側）。キャッシュはリポジトリの外に置く。
// 鍵: 写真の中身のハッシュ・delegate（--cpu かどうか）・倍率・モデルの指定・Chrome の版・検出のコードのハッシュ
//   （js/detector.js から import でたどれるファイル全部・dev/eval.js・dev/evalcore.js・vendor/mediapipe の全部・
//   models の全部・--model のファイル）・キャッシュの形の版。どれかが変われば別の鍵になり、検出し直して作り直す。
// 中身の形と、読み戻して同じ値になるかの確かめは dev/evalcore.js の末尾（encodeIfExact・decodeCache）。
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, rename, mkdir, stat } from 'node:fs/promises';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CACHE_VERSION = 1;
export const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

async function filesUnder(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await filesUnder(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

// file から相対の import（静的な import・export from・import()）でたどれる .js / .mjs
async function importClosure(entry) {
  const seen = new Set();
  const todo = [resolve(entry)];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    // コメントの中の文字列などで、無いファイルを指したときは飛ばす
    const src = await readFile(f, 'utf8').catch(() => null);
    if (src === null) continue;
    seen.add(f);
    const re = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
    for (const m of src.matchAll(re)) todo.push(resolve(dirname(f), m[1]));
  }
  return [...seen];
}

// 鍵に入れるファイル（絶対パス、並べ替え済み）
export async function detectionFiles(modelPath = null) {
  const files = new Set([
    ...await importClosure(join(ROOT, 'js/detector.js')),
    join(ROOT, 'dev/eval.js'),
    join(ROOT, 'dev/evalcore.js'),
    ...await filesUnder(join(ROOT, 'vendor/mediapipe')),
    ...await filesUnder(join(ROOT, 'models')),
  ]);
  if (modelPath) {
    const p = resolve(ROOT, modelPath);
    if ((await stat(p).catch(() => null))?.isFile()) files.add(p);
  }
  return [...files].sort();
}

// 検出のコードとモデルのハッシュ（ファイルの相対パスと中身）
export async function detectionCodeHash(modelPath = null) {
  const files = await detectionFiles(modelPath);
  const h = createHash('sha256');
  for (const f of files) {
    h.update(relative(ROOT, f));
    h.update('\0');
    h.update(sha(await readFile(f)));
    h.update('\0');
  }
  return { hash: h.digest('hex'), files: files.length };
}

// 写真ごとの鍵
export async function photoKeys({ samplesDir, names, cpu, scale, model, chrome, codeHash }) {
  const keys = {};
  for (const n of names) {
    const photo = sha(await readFile(join(samplesDir, n)));
    keys[n] = sha(JSON.stringify({ v: CACHE_VERSION, photo, delegate: cpu ? 'CPU' : 'GPU', scale, model: model ?? null, chrome, code: codeHash }));
  }
  return keys;
}

// キャッシュのフォルダ（--cache=<フォルダ>。無ければ正解の JSON と同じフォルダの cache/）。リポジトリの中は断る
export function cacheDirOf(flagValue, expectPath) {
  const dir = resolve(flagValue || join(dirname(resolve(expectPath)), 'cache'));
  if (dir === ROOT || dir.startsWith(ROOT + sep)) throw new Error(`キャッシュのフォルダがリポジトリの中: ${dir}`);
  return dir;
}

export async function readEntries(dir, keys) {
  const out = {};
  for (const [n, k] of Object.entries(keys)) {
    try {
      const e = JSON.parse(await readFile(join(dir, `${k}.json`), 'utf8'));
      if (e.v === CACHE_VERSION && e.key === k) out[n] = e;
    } catch { /* 無い・壊れている → 検出し直す */ }
  }
  return out;
}

// 1 枚ずつ一時ファイルに書いてから名前を変える（同時に回した評価が同じ鍵を書いても壊れない）
export async function writeEntry(dir, key, entry) {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `${key}.${process.pid}.tmp`);
  await writeFile(tmp, JSON.stringify({ v: CACHE_VERSION, key, ...entry }));
  await rename(tmp, join(dir, `${key}.json`));
}
