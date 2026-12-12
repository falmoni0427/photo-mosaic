// 評価 4 本（1 倍と拡大した組 × GPU・CPU）を同時に回す（それぞれ別の headless Chrome と別のポート）。
// チェックに出す前の「全部の評価」はこれで回す（--quick・--only なし、--no-cache で。tools/README.md の評価の節）。
//
// 使い方: node tools/eval-all.mjs <写真のフォルダ> <拡大した写真のフォルダ> <正解.json> <出力先> --big-scale=<倍率>
//           --faces=… --config=… [--extra=…] [--known=…] [--jobs=4] [--only=x1-gpu,x4032-cpu] [--timeout=秒]
//           [--no-cache] [--cache=<フォルダ>] [--images] [--quick] [--time2]
//   --big-scale・--jobs・--only・--timeout 以外の -- の引数は、そのまま tools/eval.mjs に渡す（意味は tools/eval.mjs の先頭）
//   --jobs: 同時に回す本数（1 以上の整数）。--timeout: 1 本の上限の秒（既定 1200。超えたら止めて失敗）
//   出力先の下に x1-gpu・x1-cpu・x4032-gpu・x4032-cpu のフォルダと、それぞれのログ（<名前>.log）、
//   まとめ eval-all.json（全部の評価か・終了コード・秒・キャッシュの命中）を出す
//   終了コード: 0 = 回した本がすべて 0（--quick・--only のときは全部の評価ではない。最後の行と eval-all.json の full で分かる）
//               1 = どれか 1 本でも 0 以外・落ちた・時間切れ・回らなかった、2 = 引数の誤り、130 = 中断（Ctrl-C など）
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EVAL = join(dirname(fileURLToPath(import.meta.url)), 'eval.mjs');
// 1 本の上限の既定（秒）。全部の評価の実測（同時 4 本・キャッシュなしで 1 本 150〜170 秒）の数倍
const DEFAULT_TIMEOUT_SEC = 1200;
const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith('--'));
const opts = args.filter((a) => a.startsWith('--'));
const has = (name) => opts.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const flag = (name) => opts.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))?.split(/=(.*)/s)[1];
const usage = (msg) => {
  if (msg) console.error(msg);
  console.error('usage: node tools/eval-all.mjs <写真のフォルダ> <拡大した写真のフォルダ> <正解.json> <出力先> --big-scale=<倍率> --faces=… --config=… [--extra=…] [--known=…] [--jobs=4] [--only=…] [--timeout=秒] [--no-cache] [--images] [--quick]');
  process.exit(2);
};
const [samplesDir, bigDir, expectPath, outDir] = pos;
const bigScale = flag('big-scale');
if (!samplesDir || !bigDir || !expectPath || !outDir || !(Number(bigScale) > 0)) usage();
const pass = opts.filter((a) => !/^--(big-scale|jobs|only|timeout)(=|$)/.test(a));
const RUNS = [
  { name: 'x1-gpu', dir: samplesDir, extra: [] },
  { name: 'x1-cpu', dir: samplesDir, extra: ['--cpu'] },
  { name: 'x4032-gpu', dir: bigDir, extra: [`--scale=${bigScale}`] },
  { name: 'x4032-cpu', dir: bigDir, extra: [`--scale=${bigScale}`, '--cpu'] },
];
const only = has('only') ? (flag('only') ?? '').split(',') : null;
const runs = only ? RUNS.filter((r) => only.includes(r.name)) : RUNS;
if (only && (runs.length !== only.length || !runs.length)) usage(`--only に知らない名前: ${only.filter((n) => !RUNS.some((r) => r.name === n)).join(',') || '（空）'}`);
// 既定は論理コア 3 つにつき 1 本（上限は本数。1 本あたり Chrome 1 つ）。同時に回すと 1 本ずつは遅くなるが、合計は短い
const jobs = has('jobs') ? Number(flag('jobs')) : Math.min(runs.length, Math.max(1, Math.floor(availableParallelism() / 3)));
if (!Number.isInteger(jobs) || jobs < 1) usage(`--jobs は 1 以上の整数: ${flag('jobs')}`);
const timeoutSec = has('timeout') ? Number(flag('timeout')) : DEFAULT_TIMEOUT_SEC;
if (!(timeoutSec > 0)) usage(`--timeout は正の秒数: ${flag('timeout')}`);
const quick = has('quick');
const noCache = has('no-cache');
// 全部の評価: 4 本とも・--quick なし（チェックの前はさらに --no-cache で回す）
const full = !quick && runs.length === RUNS.length;
await mkdir(outDir, { recursive: true });

// --quick の結果は result-quick.json。出力先に前の全部の評価の result.json が残っていれば、取り違えないよう知らせる
async function staleResults() {
  const found = [];
  for (const r of runs) if (await stat(join(outDir, r.name, 'result.json')).catch(() => null)) found.push(join(outDir, r.name, 'result.json'));
  return found;
}
const stale = quick ? await staleResults() : [];
const staleNote = stale.length ? `!! 出力先に前の result.json がある（今回の --quick の結果ではない）: ${stale.join(' ')}` : null;
if (staleNote) console.log(staleNote);

// 動いている子。中断（Ctrl-C・SIGTERM）と時間切れのときに止める。子の eval.mjs は SIGINT で Chrome を閉じて終わる
// （playwright の既定の SIGINT の扱い）。15 秒たっても終わらなければ SIGKILL
const live = new Set();
const queue = [...runs];
let interrupted = null;
function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGINT');
  setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 15_000).unref();
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (interrupted) return;
    interrupted = sig;
    queue.length = 0;
    console.log(`\n!! ${sig} を受けたので、動いている評価 ${live.size} 本を止める`);
    for (const c of live) stop(c);
  });
}

async function readTiming(name) {
  try { return JSON.parse(await readFile(join(outDir, name, 'timing.json'), 'utf8')); } catch { return null; }
}

async function runOne(r) {
  const log = await open(join(outDir, `${r.name}.log`), 'w');
  const t = performance.now();
  const started = Date.now();
  // --dump=<フォルダ> は本ごとに <フォルダ>/<本の名前> へ分ける（Task 11a）
  const own = pass.map((a) => (a.startsWith('--dump=') ? `${a}/${r.name}` : a));
  const child = spawn(process.execPath, [EVAL, r.dir, expectPath, join(outDir, r.name), ...own, ...r.extra], { stdio: ['ignore', log.fd, log.fd] });
  live.add(child);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    console.log(`!! ${r.name}: ${timeoutSec} 秒を超えたので止める（失敗にする）`);
    stop(child);
  }, timeoutSec * 1000);
  const [code, signal] = await new Promise((ok) => {
    child.on('exit', (c, s) => ok([c, s]));
    child.on('error', (e) => { console.error(`${r.name}: ${e.message}`); ok([null, 'spawn-error']); });
  });
  clearTimeout(timer);
  live.delete(child);
  await log.close();
  const sec = (performance.now() - t) / 1000;
  // キャッシュの命中（eval.mjs の timing.json。前の回の timing.json を読まないよう、この本を始めた後に書かれたものだけ）
  const tm = await readTiming(r.name);
  const st = await stat(join(outDir, r.name, 'timing.json')).catch(() => null);
  const fresh = tm && st && st.mtimeMs >= started - 1000;
  let cache = '-';
  if (fresh && tm.cache === 'off') cache = 'キャッシュなし';
  else if (fresh) {
    const v = Object.values(tm.cache);
    cache = `命中 ${v.filter((x) => x === 'hit').length}/${v.length}・検出し直し ${v.filter((x) => x !== 'hit').length}・新しく保存 ${tm.cacheSaved ?? '-'}`;
  }
  const ok = code === 0 && !timedOut;
  console.log(`${r.name}: 終了コード ${code ?? '-'}${signal ? `（${signal}）` : ''}${timedOut ? '（時間切れ）' : ''}  ${sec.toFixed(1)} 秒  検出: ${cache}  → ${join(outDir, `${r.name}.log`)}`);
  return { name: r.name, code, signal, timedOut, ok, sec, cache };
}

const T0 = performance.now();
console.log(`評価 ${runs.length} 本を ${jobs} 本ずつ同時に回す: ${runs.map((r) => r.name).join('・')}（1 本の上限 ${timeoutSec} 秒。渡す引数: ${pass.join(' ') || 'なし'}）`);
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, runs.length) }, async () => {
  while (queue.length) results.push(await runOne(queue.shift()));
}));
const totalSec = (performance.now() - T0) / 1000;
results.sort((a, b) => runs.findIndex((r) => r.name === a.name) - runs.findIndex((r) => r.name === b.name));
const bad = results.filter((r) => !r.ok);
const missing = runs.filter((r) => !results.some((x) => x.name === r.name)).map((r) => r.name);
const failed = bad.length > 0 || missing.length > 0 || results.length !== runs.length;
const usedCache = !noCache;

// 最後の行: 全部の評価かどうかと、キャッシュを使ったかをはっきり出す（作業中の確認の合格を、チェックの前の合格と取り違えない）
const notFull = [];
if (quick) notFull.push('--quick（写真と確かめを減らした軽い確認）');
if (runs.length !== RUNS.length) notFull.push(`${RUNS.length} 本のうち ${runs.length} 本だけ（--only）`);
let verdict;
if (interrupted) verdict = `!! 中断（${interrupted}）。止めた・回らなかった評価がある`;
else if (failed) verdict = `!! 失敗: ${[...bad.map((r) => `${r.name}${r.timedOut ? '（時間切れ）' : ''}`), ...missing.map((n) => `${n}（回らなかった）`)].join('・')}`;
else if (!full) verdict = `!! 全部の評価ではない: ${notFull.join('、')}。回した本はすべて終了コード 0。軽い確認です。チェックの前は全部を --no-cache で回してください`;
else if (usedCache) verdict = '全部の評価（4 本・--quick なし）がすべて終了コード 0。ただし検出のキャッシュを使った（チェックの前は --no-cache で回す）';
else verdict = '全部の評価（4 本・--quick なし・--no-cache）がすべて終了コード 0';
await writeFile(join(outDir, 'eval-all.json'), JSON.stringify({
  full, quick, only, noCache, verdict, jobs, timeoutSec, interrupted, pass, totalSec, staleResults: stale, missing, runs: results,
}, null, 1));
console.log(`\n合計 ${totalSec.toFixed(1)} 秒。`);
for (const r of results) console.log(`   ${r.name}: 検出 ${r.cache}`);
if (staleNote) console.log(staleNote);
console.log(verdict);
process.exit(interrupted ? 130 : failed ? 1 : 0);
