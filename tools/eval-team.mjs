// 1 人タップしたときのチームの見つけ方（Task 11a）を、tools/eval.mjs の --dump で書き出した検出の結果と画素から
// node だけで数え直す（Chrome も検出器も使わない。判定の決め方を変えたときに数秒で確かめるため）。
// 正式な確かめは tools/eval-all.mjs（--no-cache）で、同じ数え方（dev/evalcore.js の teamRecall・appReach。どちらもアプリの
// 選ぶ画面と同じ setupTap）が GPU・CPU と 1 倍・拡大した組の 4 本で走る。ここでの数字は、書き出したときの検出の結果に対するもの。
//
// 使い方: node tools/eval-team.mjs <書き出したフォルダ>... [--reach] [--rows] [--taps[=1,2,3,5]]
//   <書き出したフォルダ>: tools/eval.mjs --dump=<フォルダ>（eval-all.mjs なら <フォルダ>/<本の名前>）
//   --reach: 指のずれ（自チームの顔の点のまわりのタップと評価の設定の slips）も数える
//   --taps: 選ぶ画面で 1・2・3・5 人タップしたときの見つけ方と他人 keep の表（Task 11b。dev/evalcore.js の tapCount。報告用で、
//     終了コードには使わない）
//   --rows: 種ごとの行も出す
//   終了コード: 色の判定の他人 keep が 1 つでもあれば 1（タップした人の枠の他人は参考）
import { teamRecall, appReach, tapCount, setEvalScale } from '../dev/evalcore.js';
import { teamSeeds, recallLines, leakLines, loadDump } from './evalteam.mjs';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split(/=(.*)/s).slice(0, 2)));
const dirs = args.filter((a) => !a.startsWith('--'));
if (!dirs.length) {
  console.error('usage: node tools/eval-team.mjs <書き出したフォルダ>... [--reach] [--rows] [--taps[=1,2,3,5]]');
  process.exit(2);
}
const short = (n) => n.replace(/^[A-Za-z]+_/, '').replace(/\.[^.]+$/, '');

let leaks = 0;
for (const dir of dirs) {
  const { info, photos } = await loadDump(dir);
  setEvalScale(info.scale);
  const t = performance.now();
  const rows = teamRecall(photos, info.expect, info.expectFace, teamSeeds(info.shirts, info.expect));
  console.log(`\n== ${dir}（${info.delegate}、倍率 ${info.scale}。${((performance.now() - t) / 1000).toFixed(1)} 秒）`);
  for (const l of recallLines(rows)) console.log(l);
  for (const l of leakLines(rows, short)) console.log(l);
  if ('rows' in flags) {
    for (const r of rows) console.log(`   ${r.method} ${r.kind} ${short(r.name)}(${r.x},${r.y}) ${r.refused ?? '色あり'} ${r.found}/${r.total} 全部 ${r.allFound}/${r.allTotal} 目印 ${r.picks.map((q) => (q.bins ? `${q.level} ${q.bins.map((b) => b * 10).join('/')}` : 'なし')).join('|') || '-'}${r.leaks.length ? ` 他人 ${r.leaks.length}` : ''}${r.tapRef.length ? ` 参考 ${r.tapRef.length}` : ''}`);
  }
  leaks += rows.reduce((a, r) => a + r.leaks.length, 0);
  if ('taps' in flags) {
    // 何人かタップしたとき（Task 11b の選ぶ画面と同じ setupTap）。報告用の表で、終了コードには使わない
    const ks = (flags.taps || '1,2,3,5').split(',').map(Number);
    const tr = tapCount(photos, info.expect, info.shirts, ks);
    console.log('   タップした人数  組  見つけた（その写真・タップした人を除く）  色の数（平均）  他人 keep（色で）  参考: タップした人の枠の他人');
    for (const k of ks) {
      const rs = tr.filter((r) => r.k === k);
      const sum = (f) => rs.reduce((a, r) => a + f(r), 0);
      const found = sum((r) => r.found), total = sum((r) => r.total);
      console.log(`   ${String(k).padStart(6)}人      ${String(rs.length).padStart(3)}  ${`${found}/${total}（${total ? ((100 * found) / total).toFixed(0) : '-'}%）`.padEnd(36)} ${(sum((r) => r.colors) / (rs.length || 1)).toFixed(1).padStart(6)}        ${String(sum((r) => r.colorLeaks.length)).padStart(4)}              ${sum((r) => r.tappedLeaks.length)}`);
    }
    for (const r of tr.filter((q) => q.colorLeaks.length).slice(0, 10)) console.log(`   !! ${r.k}人 ${short(r.name)} 組 ${r.start}: ${r.colorLeaks.slice(0, 4).join(' ')}`);
  }
  if ('reach' in flags) {
    const sc = (v) => Math.round(v * info.scale);
    const reach = appReach(photos, info.expect, { radius: sc(60), step: Math.max(1, sc(8)), slips: info.slips });
    console.log(`   指のずれ: タップ ${reach.taps}（${JSON.stringify(reach.reasons)}）、色を足した ${reach.coloured}、数えた組 ${reach.distinct}、色で他人 keep のタップ ${reach.leaks.length}、参考: タップした人の枠の他人 ${reach.tapRef.length}`);
    for (const l of reach.leaks.slice(0, 10)) console.log(`   !! ${short(l.name)}(${l.x},${l.y})${l.label ? ` ${l.label}` : ''}: ${l.leaks.slice(0, 4).join(' ')}`);
    leaks += reach.leaks.length;
  }
}
process.exit(leaks ? 1 : 0);
