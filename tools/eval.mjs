// サンプル写真で人物検出と自動分類を評価する。写真・正解データ・写真に紐づく点（教え方・タップ・名指し）はすべて
// リポジトリ外に置き、引数で渡す（写真の名前や座標をリポジトリに書かない）。
//
// 使い方: node tools/eval.mjs <samplesDir> <expectPath> <outDir> --faces=顔の点の追加.json --config=評価の設定.json
//           [--extra=正解の追加.json] [--known=既知の未検出.json] [--scale=倍率] [--model=パス] [--cpu]
//           [--no-cache] [--cache=フォルダ] [--images] [--quick] [--time2]
//   4 本（1 倍・拡大した組 × GPU・CPU）をまとめて同時に回すときは tools/eval-all.mjs（チェックの前は 4 本とも、
//   --quick なし・--no-cache で全部回す。GPU ドライバ・OS・Chrome の更新後も --no-cache）
//   速さの口（どれも結果の数字は変えない。result.json は時間の値のほかは同じになる）:
//     検出のキャッシュ: 人と顔の検出の結果を、写真の中身・delegate・倍率・モデル・Chrome の版・検出のコードのハッシュを
//       鍵にして <expectPath> と同じフォルダの cache/（--cache=フォルダ で変える。リポジトリの中は断る）に置き、次から
//       使う（tools/evalcache.mjs）。コードやモデルが変われば鍵が変わって検出し直す。--no-cache で読みも書きもしない。
//       キャッシュを使っても検出器は読み込んで close() する（通信の確かめを変えないため）
//     --images: 枠付きの画像と cuts-<写真>-<判定>.png を書き出す（既定は書き出さない）
//     --time2: 検出の時間の 2 回目を測る（既定は測らない。キャッシュを使った写真は測れない）
//     --profile=<ファイル>: ページの読み込みから評価までの CPU プロファイル（.cpuprofile）を書く（どこが重いかを調べる用）
//     --cut-sweep: くり抜きの見直しの値（足の伸ばし）を変えたときの表を出す（Task 12b。参考で、
//       終了コードには使わない。dev/evalcore.js の cutSweep）
//     --dump=<フォルダ>: 写真ごとの検出の結果と表示用の縮小の画素を書き出す（リポジトリの中は断る）。tools/eval-team.mjs が
//       それを読んで、判定の決め方を変えたときの「1 人タップしたときの見つけ方」を node だけで数え直す（Task 11a）。
//       eval-all.mjs に付けると本ごとに <フォルダ>/<本の名前> に分ける
//     --quick: 作業中の軽い確かめ。教え方（config.scenarios）の写真だけで回し、指のずれの補助の数字を省く。
//       その写真が全部キャッシュにあれば検出器も読み込まない（close() 後の通信の確かめも省く）。
//       省いたものをログの先頭と最後に出し、結果は result-quick.json に書く（result.json は書かない。出力先は
//       全部の評価と別のフォルダにする）
//   時間の内訳は最後の表と timing.json に出す（result.json には入れない）
//   <expectPath>:{ 写真名: { own: [[x, y]...], other: [[x, y]...] } }（own・other は顔の位置の点）
//   --extra: 正解の追加（<expectPath> と同じ形。顔の位置でない点の写真はここに置き、くり抜きの評価には --faces の点を使う）
//   --faces: 顔を単位にした守りの評価だけに使う顔の位置の点（--extra の写真の分）。付けないと評価を止める
//   --config: 写真に紐づく点。{ scenarios: { "(1)": [{ name, x, y }], ... }, shirts: { 写真名: [[x, y]...] },
//     adults: [{ name, x, y, label }], memoryPhotos: [写真名...], slips: [{ name, x, y, label }],
//     faceTaps: { coach: [[x, y]...], coach2: [[x, y]...] }, named: { otherNoMore: [[写真名, x, y]...], dupOwn: [[写真名, x, y]...] } }
//     scenarios の "(1)" は 1 人だけ教える教え方で、くり抜きの評価のチームの色にも使う（必須）
//   --known: delegate ごとに許す未検出（{ "GPU": [[写真名, x, y]...], "CPU": [...] }）。許した点も毎回表示する。
//     "named": 名指しの確かめの既知の例外 [{ kind: "dupOwn", name: 写真名, x, y, delegate: "GPU"|"CPU", scaled: 倍率を掛けた組か,
//       min: 許す値の下限, why: 理由 }]（Task 12c）。写真・点・delegate・倍率・名指しの種類がすべて一致し、値が min 以上のときだけ
//       許して、理由と一緒に毎回表示する（名指しの違反には数えない）。ほかのキー（Task 10 の "boxRemoval" など）は読まない
//   --scale: 写真を拡大した組（例: 4032 幅）を評価するとき、正解・設定・既知の未検出の点と、評価の窓の大きさ
//     （evalcore.js の点の窓・指のずれの半径と間隔）に掛ける倍率。点は Math.round(v × 倍率) でそろえる
//   --cpu: GPU を試さずに CPU（wasm）で検出する。スマホで CPU に落ちたときも他人が残らないことを確かめる
//   既定の手順: 同じ引数で GPU（--cpu なし）と CPU（--cpu、outDir は別）を 1 つずつ回し、どちらかの終了コードが 0 でなければ失敗とする
//   終了コード 1: 相手側が残る・記憶で残る・指のずれ・一覧に無い相手側の未検出（点を含む枠も安全網も無い）・外部通信・CSP 違反、
//     くり抜きの確かめ（形の外で見えた画素・不変 4〜6）・× と外枠を広げる確かめ・名指しの確かめ（重複枠）のどれか。
//     くり抜きで他人が見える数は参考で、終了コードに入れない（Task 12b の方針の変更）
//   くり抜き（Task 12。設計メモの「モザイクは「枠の中は必ずぼける」。自動のモザイクは手前の自チームの子をくり抜く」）:
//     正解／1 枠だけ／(1)A／areas（囲んだ範囲）／coach（(1)A で faceTaps.coach の点のモザイクを ×）／coach2 で、保存される
//     画像のぼかしの強さ（アプリと同じ faces.js の計画）を、同じ状態をくり抜かない計画と比べる。
//     くり抜きで見えるようになった他人の顔: other の点の 21×21 の窓で見える割合が増えて 1 割以上か、点そのものが見える。
//       教え方の案ごと・保存して当てた判定・総当たり・記憶の行列の状態でも数える。Task 12b の方針の変更（くり抜きはいつも
//       行い、見えた相手は利用者が囲んで隠す）で、数えて「参考」と表示するが失敗にはしない（名指しの他人の点も同じ）。
//     自動のモザイクはぼかさない人の形以外を隠す: くり抜いて見えるようになった画素が、ぼかさない人の形（評価が独自に
//       決める。上 1/4 は中央 1/2、その下は全幅）と作らなかったかけらの、縁の帯の幅の中に収まる。
//     不変 4: くり抜かない計画で見えている own が見えなくならない。
//     不変 5（修正ラウンド 1）: ぼかさない人を 1 人ずつタップでぼかすと、その人の頭の位置の顔の中心の強さが 0.9 以上。
//     不変 6（Task 8b）: 利用者の［ぼかす］の範囲の中は必ず強さ 1（判定 areas）。
//     名指し: named.otherNoMore の点がくり抜きで見えるようにならない（参考）、named.dupOwn（同じ子の重複枠）の子が 1 枠だけでも
//       見える（失敗にする。--known の "named" の既知の例外は許して表示する）。
//     参考に、体がぼける子（子の四角の 1 割以上がぼける）の数を、くり抜かない → くり抜くで出す。
//     くり抜いた形を目視する画像 cuts-<写真>-<判定>.png を outDir に出す（--images のとき）
//   serve を起動 → headless Chrome で dev/eval.html を開く → 教え方（シナリオ）ごとに、アプリと同じ流れ
//   （選ぶ画面のタップ → ［次へ］の判定 → 服装の記憶。Task 11b fix round 1 で、アプリと同じ teamcolor.js の setupTap に）で
//   評価し、集計・result.json（--images なら枠付き画像も）を outDir に保存する。
//
// シナリオ（Task 6b の評価。候補の画面はなくしたので、案はいつも 1 つ（A・決め方 'mark'））
//   (1) 自チームの子 1 人（胴体をタップ）だけ教える → 案 A
//   (2) (1) の案のうち最良の案（候補の画面があったころの名残り。今は (1) の案 A と同じ）
//   (3) 既定の 3 人教え（正解の点＝顔の位置）→ 案 A
//   (3s) (3) と同じ 3 人の胴体をタップした場合 → 案 A
//   相手側（other）が色の判定で残らないことを確かめる（失敗）。タップした人の枠の中の相手側は参考
//   （指のずれで後ろの人を選ぶと、画面で明るく見えるので利用者が気づいて外す。設計メモの追記）。
//   さらに、own の点（顔の位置）と胴体の点（shirts）を 1 つずつ教える総当たりでも確かめる（fix round 1）
// 集計
//   own 合格:   点を含む枠のうち最小のものがぼかさない。点を含む枠がなければ「未検出」
//               strict: さらに点（顔）がほかのぼかす枠にもかからない（ぼかすが優先なので、顔が実際に見える）
//   other 合格: 点を含む枠のうち最小のものがぼかす。不合格はぼかさない（残ってしまう）と未検出に分けて数える
//   指のずれ: slips のタップと、own の点から 60px 以内のタップ（evalcore.js の appReach）。色の判定で相手側が残れば
//               失敗、タップした人の枠の相手側は参考
//   1 人タップしたときの見つけ方（Task 11a）: 自チームの各人（shirts の胴体の点・own の顔の点）を 1 人ずつタップして、
//               その写真の自チームを何人見つけたか・色を足さなかった割合・他人 keep（色で。失敗）・タップした人の枠の
//               他人（参考）を表にする（evalcore.js の teamRecall）
//   記憶の行列: memoryPhotos の写真の own の点と胴体の点すべてと adults の人を 1 人ずつ（ぼかしている人だけ）
//               タップでぼかさないにして記憶させ、全部の写真の相手側が自動でぼかさないになる数。その最悪値
//               （Task 6c で全部の写真に広げた。memoryPhotos の正解が無いと実行しない）。
//               ※ Task 9 でアプリの服の記憶はやめた。js/memory.js を残している間の確かめとして数え続ける（アプリでは使っていない）
//   × と外枠を広げる判定（Task 9 fix round 1・Task 12）: (1)A の状態で、監督・コーチのタップの点のモザイクと、2 人以上の枠を
//               まとめたモザイクの 1 つを消す（editor.js の removeBox）・外枠を 1 割ずつ広げる（moveBox）。消したモザイクがぼかして
//               いた所（かけら・穴の顔と縁の帯）の外で新しく見える画素が写真全体で 0（「消したモザイクの範囲だけが見える」）。
//               消したモザイクの中で見えるようになった他人の点は参考に出す（利用者が消したので許す）。
//               2 人以上の正解の人にまたがるまとめた四角が無いか（evalcore.js の boxRemoval）
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { startServer } from './serve.mjs';
import { detectionCodeHash, photoKeys, cacheDirOf, readEntries, writeEntry, ROOT } from './evalcache.mjs';
// own が「見える」の基準は、評価のページと同じ値（dev/evalcore.js）
import { SEEN, recallSummary } from '../dev/evalcore.js';
import { teamSeeds, recallLines, leakLines } from './evalteam.mjs';

const TIMEOUT_MS = 1_800_000;

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split(/=(.*)/s).slice(0, 2)));
const [samplesDir, expectPath, outDir] = args.filter((a) => !a.startsWith('--'));
if (!samplesDir || !expectPath || !outDir || !flags.faces || !flags.config) {
  console.error('usage: node tools/eval.mjs <samplesDir> <expectPath> <outDir> --faces=顔の点の追加.json --config=評価の設定.json [--extra=正解の追加.json] [--known=既知の未検出.json] [--scale=倍率] [--model=パス] [--cpu] [--no-cache] [--cache=フォルダ] [--images] [--quick] [--time2]');
  process.exit(2);
}
const SCALE = flags.scale ? Number(flags.scale) : 1;
if (!(SCALE > 0)) {
  console.error(`--scale が正の数でない: ${flags.scale}`);
  process.exit(2);
}
// 点の倍率（拡大した写真の組の評価）。どの一覧も同じ丸めにして、点どうしの一致（既知の未検出・名指し）を保つ
const sc = (v) => Math.round(v * SCALE);
const scPts = (list) => list.map(([x, y]) => [sc(x), sc(y)]);
const scExpect = (e) => Object.fromEntries(Object.entries(e).map(([n, v]) => [n, { ...v, own: scPts(v.own ?? []), other: scPts(v.other ?? []) }]));
const scTap = (t) => ({ ...t, x: sc(t.x), y: sc(t.y) });
const scNamed = (list) => list.map(([n, x, y]) => [n, sc(x), sc(y)]);
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
// 表示用の短い写真名（カメラが付ける英字＋「_」の頭と、拡張子を外す）
const short = (n) => n.replace(/^[A-Za-z]+_/, '').replace(/\.[^.]+$/, '');

const config = await readJson(flags.config);
const SCENARIOS = Object.fromEntries(Object.entries(config.scenarios ?? {}).map(([k, v]) => [k, v.map(scTap)]));
if (!SCENARIOS['(1)']) {
  console.error('--config の scenarios に "(1)"（1 人だけ教える教え方）がありません');
  process.exit(2);
}
// 1 人だけ教える総当たり（fix round 1）: own の点（顔の位置）すべてと、胴体をタップした点。どの案でも相手側が
// 残らないこと・記憶の行列が 0 であることを確かめる（利用者は顔をタップすることも多いため）
const SHIRTS = Object.fromEntries(Object.entries(config.shirts ?? {}).map(([n, v]) => [n, scPts(v)]));
const ADULTS_ALL = (config.adults ?? []).map(scTap);
// 記憶の行列は全部の写真を記憶元・当て先にする（Task 6c。一部の写真だけを見ていて、別の写真の子を覚えさせると
// 審判・相手が残る漏れを見落とした）。1 枚でも欠けたら評価を失敗にする（--extra の付け忘れなど）
const MEMORY_PHOTOS_ALL = config.memoryPhotos ?? [];
// 指のずれ（fix round 3 の再レビューで見つかった例）: 自チームの顔の少し外をタップすると、後ろの人の枠を脚の高さで選ぶ
const SLIPS = (config.slips ?? []).map(scTap);
const FACE_TAPS = { coach: scPts(config.faceTaps?.coach ?? []), coach2: scPts(config.faceTaps?.coach2 ?? []) };
const NAMED_ALL = { otherNoMore: scNamed(config.named?.otherNoMore ?? []), dupOwn: scNamed(config.named?.dupOwn ?? []) };

const expect = scExpect(await readJson(expectPath));
// くり抜きの評価の点: <expectPath>（顔の位置）に --faces（--extra の写真の顔の位置）を重ねる
const expectFace = { ...scExpect(await readJson(expectPath)), ...scExpect(await readJson(flags.faces)) };
// 既知の未検出: { "GPU": [[写真名, x, y]...], "CPU": [...] }（写真の座標なのでリポジトリ外に置く）
const knownFile = flags.known ? await readJson(flags.known) : {};
const knownAll = Object.fromEntries(Object.entries(knownFile).filter(([k]) => k === 'GPU' || k === 'CPU').map(([k, v]) => [k, scNamed(v)]));
// 名指しの確かめの既知の例外（Task 12c。--known の "named"）
const KNOWN_NAMED = knownFile.named ?? [];
if (flags.extra) Object.assign(expect, scExpect(await readJson(flags.extra)));
// --quick: 教え方（config.scenarios）で使う写真だけを残す。ほかの写真は検出もしない（写真名は設定から決まる）
const QUICK = 'quick' in flags;
const quickDrop = new Set();
const quickSkipped = [];
if (QUICK) {
  const keep = new Set(Object.values(SCENARIOS).flat().map((t) => t.name));
  for (const n of Object.keys(expect)) if (!keep.has(n)) quickDrop.add(n);
  for (const n of quickDrop) { delete expect[n]; delete expectFace[n]; }
  quickSkipped.push(`写真 ${quickDrop.size} 枚（${[...quickDrop].map(short).join('・')}）の検出と、その写真の分の評価（記憶の行列の記憶元と当て先・単タップの総当たり・指のずれ・顔の評価・名指し・既知の未検出）`);
  quickSkipped.push('指のずれの総当たりの補助の数字（小さい枠が無いとした場合）');
}
const inRun = (n) => !quickDrop.has(n);
const ADULTS = ADULTS_ALL.filter((t) => inRun(t.name));
const MEMORY_PHOTOS = MEMORY_PHOTOS_ALL.filter(inRun);
const NAMED = { otherNoMore: NAMED_ALL.otherNoMore.filter(([n]) => inRun(n)), dupOwn: NAMED_ALL.dupOwn.filter(([n]) => inRun(n)) };
const known = Object.fromEntries(Object.entries(knownAll).map(([k, v]) => [k, v.filter(([n]) => inRun(n))]));
const names = Object.keys(expect);
const missing = MEMORY_PHOTOS.filter((n) => !expect[n]);
if (missing.length) {
  console.error(`記憶の行列に必要な写真の正解がありません: ${missing.join(', ')}（--extra を付けてください）`);
  process.exit(2);
}
// 記憶元: own の点（顔）・胴体の点・adults。同じ枠を選ぶ点が重なってもよい（行列が少し長くなるだけ）
const memorySources = [
  ...MEMORY_PHOTOS.flatMap((n) => [...expect[n].own, ...(SHIRTS[n] ?? [])].map(([x, y]) => ({ name: n, x, y }))),
  ...ADULTS,
];
await mkdir(outDir, { recursive: true });

if (QUICK) {
  console.log(`!! --quick（作業中の軽い確かめ。チェックに出す前は全部を回す）。省いたもの:\n   - ${quickSkipped.join('\n   - ')}\n   結果は result-quick.json に書く`);
  if (await stat(join(outDir, 'result.json')).catch(() => null)) console.log(`!! 出力先に前の result.json がある（今回の結果ではない）: ${join(outDir, 'result.json')}`);
}
console.log(`倍率 ${SCALE}。記憶の行列の記憶元: ${MEMORY_PHOTOS.map((n) => `${short(n)} ${memorySources.filter((s) => s.name === n).length}`).join('・')}（adults ${ADULTS.length} を含む）`);
// own は「点を含む最小の枠がぼかさない」/「さらに顔がほかのぼかす枠にもかからない（strict）」
const perPhoto = (scores) => names.map((n) => `${short(n)} own ${scores[n].own.pass}(${scores[n].own.strict})/${scores[n].own.total} other残り ${scores[n].other.kept.length}`).join(' | ');
const sweep = {};
for (const n of names) {
  for (const [x, y] of expect[n].own) sweep[`顔 ${short(n)}:${x}:${y}`] = [{ name: n, x, y }];
  for (const [x, y] of SHIRTS[n] ?? []) sweep[`胴体 ${short(n)}:${x}:${y}`] = [{ name: n, x, y }];
}
// 記憶の行列の最悪: 枠の判定で残る相手側の数（失敗にする）。くり抜きで見えるようになる他人の顔の数（Task 6e・12、
// レビュー I4）は、Task 12b の方針の変更（くり抜きはいつも行い、見えた相手は利用者が囲んで隠す）で参考にし、別に数える
const memWorst = (c) => Math.max(0, ...c.matrix.map((m) => m.leaks.length));
const memCutWorst = (c) => Math.max(0, ...c.matrix.map((m) => m.cutLeak?.length ?? 0));
// くり抜きで他人が見える数（参考。終了コードには使わない）の印
const REF = '参考（方針の変更で失敗にしない）';

// くり抜きの見直しの値の表（--cut-sweep。Task 12b。dev/evalcore.js の cutSweep。参考で、終了コードには使わない）。
// 値ごとに、判定（正解・1 枠だけ・(1)A）ごとの写真の合計: 体がぼける子・足元がぼける子 / 子の数、くり抜きで見える他人、
// 他人の顔の漏れ。名指しの重複枠（1 枠だけ）の own の窓の見える割合も出す
function printCutSweep(photos) {
  const SNS = ['truth', 'single', 'auto'];
  const out = {};
  console.log('\n== くり抜きの見直しの値の表（--cut-sweep。参考。体・足元は子の四角・足の帯の 1 割以上がぼける子、他人は点が子の四角の中で顔か体の 1 割以上が見えるようになる数）');
  for (const fam of ['foot']) {
    const first = Object.values(photos).flatMap((ph) => Object.values(ph.scen)).find((s) => s.sweep)?.sweep[fam] ?? [];
    console.log('   足の伸ばし（子の四角の高さの割合。faces.js の既定の値の行が今の計画）');
    out[fam] = first.map((row, j) => {
      const per = {};
      for (const sn of SNS) {
        const t = { kids: 0, feet: 0, total: 0, others: [], faceLeak: 0, feetRects: [] };
        for (const [n, ph] of Object.entries(photos)) {
          const s = ph.scen[sn];
          if (!s?.sweep) continue;
          const r = s.sweep[fam][j];
          t.kids += r.kids; t.feet += r.feet; t.total += s.kids.total; t.faceLeak += r.faceLeak;
          t.others.push(...r.others.map((pt) => `${short(n)}(${pt})`));
          t.feetRects.push(...r.feetRects.map((q) => `${short(n)}[${q}]`));
        }
        per[sn] = t;
      }
      const dup = NAMED.dupOwn.map(([n, x, y]) => {
        const i = (expectFace[n]?.own ?? []).findIndex(([a, b]) => a === x && b === y);
        return i < 0 ? '-' : photos[n]?.scen.single?.sweep?.[fam][j].own[i];
      });
      console.log(`     ${String(row.v).padEnd(5)} ${SNS.map((sn) => `${sn} 体 ${per[sn].kids}・足 ${per[sn].feet}/${per[sn].total} 他人 ${per[sn].others.length} 顔 ${per[sn].faceLeak}`).join(' | ')} | 重複枠 ${dup.join(' ')}`);
      for (const sn of SNS) if (per[sn].others.length) console.log(`        ${sn} 他人: ${per[sn].others.join(' ')}`);
      for (const sn of SNS) if (per[sn].feetRects.length) console.log(`        ${sn} 足元がぼける子の四角: ${per[sn].feetRects.join(' ')}`);
      return { v: row.v, per, dup };
    });
  }
  return out;
}

// 時間の内訳（result.json には入れず、timing.json と最後の表に出す）
const T_START = performance.now();
const timing = [];
const lap = async (label, fn) => {
  const t = performance.now();
  try { return await fn(); } finally { timing.push({ label, ms: performance.now() - t }); }
};

const server = await startServer(0, samplesDir);
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
let exitCode = 0;
// 中断（Ctrl-C・SIGTERM・tools/eval-all.mjs の時間切れ）: Chrome を閉じてから終わる。playwright の既定の扱いに
// 任せると、子として回したときに Chrome が残ることがあったため、自分で閉じる。ページが重い計算の最中だと閉じ終わら
// ないことがあるので、5 秒で閉じ終わらなければ、このプロセスが起こした子（Chrome）を SIGKILL してから終わる
let launching = null, stopping = false;
function killChildren() {
  let pids = [];
  try { pids = execFileSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number); } catch { /* 子なし */ }
  for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* もう無い */ } }
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    console.error(`\n!! ${sig} を受けたので、Chrome を閉じて止める`);
    const closed = launching ? launching.then((b) => b.close()).then(() => true, () => false) : Promise.resolve(true);
    const ok = await Promise.race([closed, new Promise((r) => setTimeout(() => r(false), 5000))]);
    if (!ok) killChildren();
    server.close();
    server.closeAllConnections?.();
    process.exit(130);
  });
}
try {
  launching = chromium.launch({ channel: 'chrome', headless: true, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  browser = await lap('ブラウザの起動', () => launching);
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  const requests = [];
  // 同じオリジン以外への通信は止めて記録する（外に出さずに検出だけする）
  const blocked = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(origin + '/') || url.startsWith('data:')) return route.continue();
    blocked.push(`${route.request().method()} ${url}`);
    return route.abort();
  });
  page.on('response', (res) => requests.push({ url: res.url(), status: res.status() }));
  page.on('requestfailed', (req) => requests.push({ url: req.url(), status: 'failed' }));
  page.on('console', (msg) => { if (msg.type() === 'warning' || msg.type() === 'error') console.log(`[page ${msg.type()}] ${msg.text()}`); });

  const q = new URLSearchParams({ imgs: names.join(',') });
  if (flags.model) q.set('model', flags.model);
  if ('cpu' in flags) q.set('cpu', '1');
  if (SCALE !== 1) q.set('scale', String(SCALE));
  if ('time2' in flags) q.set('time2', '1');
  if (QUICK) q.set('quick', '1');
  // 検出のキャッシュ（tools/evalcache.mjs）。読み込みの前にページへ渡す（通信を増やさないよう、ファイルとしては配信しない）
  const useCache = !('no-cache' in flags);
  let cacheDir = null, cacheKeys = null;
  if (useCache) {
    await lap('キャッシュの鍵（写真・コード・モデルのハッシュ）', async () => {
      cacheDir = cacheDirOf(flags.cache, expectPath);
      const code = await detectionCodeHash(flags.model);
      cacheKeys = await photoKeys({ samplesDir, names, cpu: 'cpu' in flags, scale: SCALE, model: flags.model, chrome: browser.version(), codeHash: code.hash });
      const entries = await readEntries(cacheDir, cacheKeys);
      await page.addInitScript((c) => { window.__evalCacheIn = c; }, entries);
      console.log(`検出のキャッシュ: ${cacheDir}（${Object.keys(entries).length}/${names.length} 枚あり。コードとモデルのファイル ${code.files}）`);
    });
  } else {
    console.log('検出のキャッシュ: 使わない（--no-cache）');
  }
  // --profile=<ファイル>: ページの読み込みから評価の終わりまでの CPU プロファイル（Chrome DevTools の .cpuprofile）を書く
  const cdp = flags.profile ? await page.context().newCDPSession(page) : null;
  if (cdp) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
  }
  await lap('ページ（検出器の読み込み・写真の検出）', async () => {
    await page.goto(`${origin}/dev/eval.html?${q}`);
    await page.waitForFunction(() => window.__evalReady || window.__evalError, null, { timeout: TIMEOUT_MS, polling: 500 });
  });
  const err = await page.evaluate(() => window.__evalError);
  if (err) throw new Error(`eval page: ${err}`);
  const meta = await page.evaluate(() => window.__evalMeta);
  const cacheInfo = await page.evaluate(() => window.__evalCacheInfo);
  // --quick で全部の写真がキャッシュにあれば、ページは検出器を読み込まない（dev/eval.js）
  const noDetector = await page.evaluate(() => window.__evalNoDetector);
  if (noDetector) quickSkipped.push('検出器の読み込みと、close() 後の外部通信・CSP 違反の確かめ（全部の写真がキャッシュにあったため。通信の数は全部の評価と違う）');
  let cacheSaved = 0;
  if (useCache) {
    const out = await page.evaluate(() => window.__evalCacheOut);
    for (const [n, e] of Object.entries(out)) await writeEntry(cacheDir, cacheKeys[n], { name: n, ...e });
    cacheSaved = Object.keys(out).length;
    console.log(`検出のキャッシュ: ${names.map((n) => `${short(n)} ${cacheInfo[n]}`).join('・')}（新しく保存 ${Object.keys(out).length} 枚）`);
  }
  timing.push({ label: '  うち検出器の読み込み', ms: meta.loadMs, sub: true });
  for (const n of names) {
    const m = meta.photos[n];
    const hit = cacheInfo[n] === 'hit';
    timing.push({ label: `  うち検出 ${short(n)}（人＋顔）${hit ? '（キャッシュ）' : ''}`, ms: m.ms, sub: true });
    if (!hit) timing.push({ label: `  うち検出 ${short(n)} の顔`, ms: m.faceMs, sub: true });
    if (m.ms2 !== undefined) timing.push({ label: `  うち検出 ${short(n)} 2 回目`, ms: m.ms2, sub: true });
  }
  // --dump=<フォルダ>: 写真ごとの検出の結果・表示用の縮小の画素を書き出す（tools/eval-team.mjs が node で数え直す。Task 11a）。
  // 写真の画素なのでリポジトリの中には書かない
  if (flags.dump) {
    const dumpDir = resolve(flags.dump);
    if (dumpDir === ROOT || dumpDir.startsWith(ROOT + sep)) throw new Error(`--dump のフォルダがリポジトリの中: ${dumpDir}`);
    await mkdir(dumpDir, { recursive: true });
    for (const n of names) {
      const d = await page.evaluate((x) => window.__dumpPhoto(x), n);
      await writeFile(join(dumpDir, `${n}.json`), d.meta);
      await writeFile(join(dumpDir, `${n}.rgba`), Buffer.from(d.b64, 'base64'));
    }
    await writeFile(join(dumpDir, 'dump.json'), JSON.stringify({ names, delegate: meta.delegate, faceDelegate: meta.faceDelegate, scale: SCALE, expect, expectFace, shirts: SHIRTS, slips: SLIPS }));
    console.log(`書き出し: ${dumpDir}（${names.length} 枚）`);
  }
  if ('cpu' in flags && meta.delegate !== 'CPU') throw new Error(`--cpu なのに delegate=${meta.delegate}`);
  if ('cpu' in flags && meta.faceDelegate !== 'CPU') throw new Error(`--cpu なのに顔の検出の delegate=${meta.faceDelegate}`);
  if (!meta.faceDelegate) throw new Error('顔の検出器を作れなかった');
  // faceExpect: くり抜きで他人の顔が見えるようにならないか（cutLeak）を、案ごと（その案のチームの色）・保存して当てた判定で数える点
  const result = await lap('教え方（(1)・(3)・(3s) など）', () => page.evaluate((payload) => window.__runEval(payload), { expect, scenarios: SCENARIOS, memorySources, faceExpect: expectFace }));
  for (const [sn, ms] of Object.entries(await page.evaluate(() => window.__evalTimes))) timing.push({ label: `  うち ${sn}`, ms, sub: true });

  console.log(`delegate=${meta.delegate} 顔の検出=${meta.faceDelegate}${meta.faceDelegateAfter !== meta.faceDelegate ? `（途中で ${meta.faceDelegateAfter}）` : ''} model=${meta.model} load=${Math.round(meta.loadMs)}ms`);
  for (const n of names) {
    const m = meta.photos[n];
    const time = cacheInfo[n] === 'hit' ? 'キャッシュ' : `${Math.round(m.ms)}ms（うち顔 ${Math.round(m.faceMs)}ms）`;
    const time2 = m.ms2 === undefined ? '' : `。2 回目 ${Math.round(m.ms2)}ms（うち顔 ${Math.round(m.faceMs2)}ms）`;
    console.log(`  ${n} 検出 ${m.count}（統合前 ${m.rawCount}）安全網 ${m.guards} 顔 ${m.faces} ${time}${time2}`);
  }

  const summary = { meta, scenarios: {}, network: null };
  // 相手側の点を含む枠（人・安全網）が無い（未検出）人は、どの教え方でもぼかされず、顔の確認シートにも出ない。
  // 教え方に関係しないので、チームの色なしの状態で数える。1 人でもいれば失敗にする（Task 6d）
  // 既知の未検出（--known の一覧で、delegate ごとに写真名と点で名指ししたもの）は許して表示だけする。一覧に無い
  // 未検出が 1 つでもあれば失敗（修正ラウンド 1。CPU での既知の 1 件を受け入れたうえで、新しい漏れを見分けるため）
  const allUndet = await lap('相手側の未検出', () => page.evaluate((e) => window.__otherUndetected(e), expect));
  const knownList = known[meta.delegate] ?? [];
  const isKnown = (u) => knownList.some(([n, x, y]) => n === u.name && x === u.point[0] && y === u.point[1]);
  const fmt = (u) => `${short(u.name)}(${u.point})`;
  const undetected = allUndet.filter((u) => !isKnown(u)).map(fmt);
  const allowed = allUndet.filter(isKnown).map(fmt);
  const healed = knownList.filter(([n, x, y]) => !allUndet.some((u) => u.name === n && u.point[0] === x && u.point[1] === y))
    .map(([n, x, y]) => `${short(n)}(${x},${y})`);
  console.log(`  相手側の未検出（枠が無く、ぼかされない）: 新しい ${undetected.length}${undetected.length ? `  !! ${undetected.join(' ')}` : ''}`);
  console.log(`  既知の未検出（${meta.delegate} の一覧で許可。ぼかされないまま）: ${allowed.length}${allowed.length ? `  ${allowed.join(' ')}` : ''}`);
  if (healed.length) console.log(`  一覧にあるが検出されるようになった点（一覧から外してよい）: ${healed.join(' ')}`);
  summary.otherUndetected = undetected;
  summary.knownUndetected = { allowed, healed, list: knownList };
  // own の点の窓（25 四方）に、持ち主の無い安全網（教え方によらず常にぼかす）がかかる数（修正ラウンド 1）
  const ownAlways = await page.evaluate((e) => window.__ownNearAlwaysGuard(e), expect);
  console.log(`  own の点の窓に、常にぼかす安全網がかかる: ${ownAlways.length}${ownAlways.length ? `  ${ownAlways.map(fmt).join(' ')}` : ''}`);
  summary.ownNearAlwaysGuard = ownAlways;
  let worstOther = 0, worstMemory = 0;
  // くり抜きで他人の顔が見える数の最悪（案ごと・保存して当てた判定と、記憶の後）。参考で、終了コードには使わない
  let cutRef = 0, cutMemRef = 0;
  // タップした人の枠に相手側の点がある数の最悪（参考。Task 11b fix round 1）
  let tapRef = 0;
  const draws = [];
  for (const [sn, r] of Object.entries(result)) {
    console.log(`\n== ${sn} 教えた点 ${SCENARIOS[sn].map((t) => `${short(t.name)}:${t.x}:${t.y}`).join(', ')}`);
    console.log(`   目印: ${r.picks.map((p) => (p.bins ? `${p.level} ${p.bins.map((b) => b * 10).join('/')}度` : '目印なし（同じ服だけ）')).join(' | ')}`);
    if (!r.candidates.length) console.log('   案なし（見分けに使える人がいない → 全員ぼかした編集画面へ）');
    for (const c of r.candidates) {
      worstOther = Math.max(worstOther, c.otherKept, c.persistKept.length);
      cutRef = Math.max(cutRef, c.cutLeak.length);
      cutMemRef = Math.max(cutMemRef, memCutWorst(c));
      if (c.persistKept.length) console.log(`      !! 保存して操作なしで当てると相手側が残る: ${c.persistKept.join(' ')}`);
      if (c.cutLeak.length) console.log(`      ${REF}: くり抜きで他人の顔が見えるようになる: ${c.cutLeak.join(' ')}`);
      tapRef = Math.max(tapRef, c.tapKept.length);
      if (c.tapKept.length) console.log(`      ${REF}: タップした人の枠に相手側の点: ${c.tapKept.join(' ')}`);
      worstMemory = Math.max(worstMemory, memWorst(c));
      console.log(`   案${c.tag} ${c.label}（1 枚目 ${c.count}人）: own 計 ${c.own}（strict ${c.ownStrict}、窓に安全網 ${c.ownGuardNear}）  other残り 計 ${c.otherKept}  記憶の行列の最悪 ${memWorst(c)}`);
      console.log(`      ${perPhoto(c.scores)}`);
      for (const n of names) for (const k of c.scores[n].other.kept) console.log(`      !! 相手側が残る: ${short(n)} 点${JSON.stringify(k.point)} #${k.id} teamScore=${k.teamScore?.toFixed(2)}`);
      for (const m of c.matrix.filter((x) => x.leaks.length)) console.log(`      !! 記憶で相手側が残る: ${short(m.name)}(${m.x},${m.y}) → ${m.leaks.join(' ')}`);
      for (const m of c.matrix.filter((x) => x.cutLeak?.length)) console.log(`      ${REF}: 記憶の後でくり抜きで他人の顔が見える: ${short(m.name)}(${m.x},${m.y}) → ${m.cutLeak.join(' ')}`);
    }
    const safe = r.candidates.filter((c) => c.otherKept === 0 && memWorst(c) === 0);
    const best = safe.sort((a, b) => b.own - a.own)[0] ?? null;
    const a = r.candidates[0];
    summary.scenarios[sn] = { teach: SCENARIOS[sn], picks: r.picks, candidates: r.candidates.map((c) => ({ ...c, team: undefined })), best: best?.tag ?? null };
    if (!a) continue;
    if (sn === '(1)') {
      draws.push([sn, a.tag, '1']);
      if (best) { draws.push([sn, best.tag, '2']); console.log(`   → (2) 最良の案: 案${best.tag}（${best.label}） own 計 ${best.own}`); }
    } else {
      draws.push([sn, a.tag, sn.replace(/[()]/g, '')]);
    }
  }
  // 記憶の行列（(1)・(2)・(3) の案ごと）の中身
  console.log('\n== 記憶の行列（覚える = タップでぼかさないにしたとき服を覚える人）※ アプリでは使っていない（Task 9 で服の記憶をやめた）。js/memory.js を残している間の確かめ');
  for (const [sn, r] of Object.entries(result)) {
    for (const c of r.candidates) {
      const counts = {};
      for (const m of c.matrix) counts[m.status] = (counts[m.status] ?? 0) + 1;
      console.log(`   ${sn} 案${c.tag}: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join('、')}  相手側が残る最悪 ${memWorst(c)}`);
      for (const m of c.matrix.filter((x) => x.label)) console.log(`      ${m.label} (${m.x},${m.y}): ${m.status}${m.extraKept?.length ? `（自動でぼかさない: ${m.extraKept.join(' ')}）` : ''}`);
    }
  }
  // 1 人だけ教える総当たり（顔・胴体）。__runEval は教え方ごとに状態を持つので、総当たりは別に呼ぶ
  const sweepResult = await lap(`単タップの総当たり（${Object.keys(sweep).length} 通り）`, () => page.evaluate((payload) => window.__runEval(payload), { expect, scenarios: sweep, memorySources, faceExpect: expectFace }));
  {
    const times = await page.evaluate((keys) => keys.map((k) => window.__evalTimes[k]), Object.keys(sweep));
    const top = Object.keys(sweep).map((k, i) => [k, times[i]]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [k, ms] of top) timing.push({ label: `  うち ${k}（上位）`, ms, sub: true });
  }
  let sweepOther = 0, sweepMemory = 0, sweepPersist = 0, sweepFace = 0, sweepFaceChecked = 0;
  const sweepRows = [];
  for (const [sn, r] of Object.entries(sweepResult)) {
    const o = Math.max(0, ...r.candidates.map((c) => c.otherKept));
    const m = Math.max(0, ...r.candidates.map(memWorst));
    cutMemRef = Math.max(cutMemRef, ...r.candidates.map(memCutWorst));
    // 保存したチームの色を、設定画面の操作なしで当てた場合（あとの回・選び直す→次へ）。fix round 2
    const p = Math.max(0, ...r.candidates.map((c) => c.persistKept.length));
    sweepOther = Math.max(sweepOther, o);
    sweepMemory = Math.max(sweepMemory, m);
    sweepPersist = Math.max(sweepPersist, p);
    const fl = r.candidates.flatMap((c) => c.cutLeak.map((s) => `${c.tag}:${s}`));
    sweepFace = Math.max(sweepFace, fl.length);
    const tk = r.candidates.flatMap((c) => c.tapKept);
    tapRef = Math.max(tapRef, tk.length);
    if (tk.length) console.log(`   ${REF}: 総当たり ${sn}: タップした人の枠に相手側の点 ${tk.join(' ')}`);
    sweepFaceChecked += r.candidates.length;
    if (fl.length) console.log(`   ${REF}: 総当たり ${sn}: くり抜きで他人の顔が見えるようになる ${fl.join(' ')}`);
    const a = r.candidates[0];
    const use = !r.allPicks?.length ? 'none' : r.allPicks[0].bins ? 'mark' : 'same';
    const g = Math.max(0, ...r.candidates.map((c) => c.ownGuardNear));
    sweepRows.push({ sn, other: o, memory: m, persist: p, own: a?.own ?? 0, ownStrict: a?.ownStrict ?? 0, guardNear: g, use, skipped: r.skipped, single: r.candidates.length === 1 });
    if (o || m || p) {
      const kept = r.candidates.flatMap((c) => names.flatMap((n) => c.scores[n].other.kept.map((k) => `${c.tag}:${short(n)}(${k.point})`)));
      console.log(`   !! 総当たり ${sn}: 相手側が残る ${o}（${kept.join(' ')}）記憶の行列 ${m} 保存して当てると ${p}`);
    }
  }
  const nFace = sweepRows.filter((x) => x.sn.startsWith('顔')).length, nShirt = sweepRows.length - nFace;
  const avg = (rows, k) => (rows.reduce((a, x) => a + x[k], 0) / Math.max(1, rows.length)).toFixed(1);
  console.log(`\n== 1 人だけ教える総当たり: 顔 ${nFace} 通り・胴体 ${nShirt} 通り（全部の案）: 相手側が残る最大 ${sweepOther}、記憶の行列の最悪 ${sweepMemory}、保存して操作なしで当てたときの最大 ${sweepPersist}`);
  for (const kind of ['顔', '胴体']) {
    const rows = sweepRows.filter((x) => x.sn.startsWith(kind));
    const cnt = (u) => rows.filter((x) => x.use === u).length;
    console.log(`   ${kind}: 目印 ${cnt('mark')}・同じ服 ${cnt('same')}・色なし ${cnt('none')}（全 ${rows.length}）、案 A の own 平均 ${avg(rows, 'own')}（strict ${avg(rows, 'ownStrict')}）`);
  }
  const guardNearMax = Math.max(0, ...sweepRows.map((x) => x.guardNear));
  console.log(`   ぼかさない own の点の窓（25 四方）に安全網がかかる数: 全部の案での最大 ${guardNearMax}（${sweepRows.filter((x) => x.guardNear).map((x) => x.sn).join(' ') || 'なし'}）`);
  console.log(`   ${REF}: くり抜きで他人の顔（21×21 の窓で 1 割以上か点）が見えるようになる: ${sweepFaceChecked} 案（その回・保存して当てた判定）で最大 ${sweepFace}`);
  summary.sweep = { rows: sweepRows, worstOther: sweepOther, worstMemory: sweepMemory, worstPersist: sweepPersist, guardNearMax, cutLeakMax: sweepFace };
  worstOther = Math.max(worstOther, sweepOther, sweepPersist);
  cutRef = Math.max(cutRef, sweepFace);
  worstMemory = Math.max(worstMemory, sweepMemory);

  // 指のずれ（fix round 3 → Task 11b fix round 1 でアプリの流れに）: 顔の少し外のタップが後ろの人の枠を脚の高さで選んだ例
  // （slips）と、自チームの顔の点から 60px 以内を 8px おきに押したタップを、選ぶ画面と同じ setupTap に通す。
  // 色の判定で相手側が残れば失敗。タップした人（後ろの人を選んだ）の枠の相手側は、画面で明るく見えるので参考
  const reachOpts = { radius: sc(60), step: Math.max(1, sc(8)) };
  const slipsIn = SLIPS.filter((t) => expect[t.name]);
  const reach = await lap('指のずれ（slips と総当たり。アプリの流れ）', () => page.evaluate((payload) => window.__appReach(payload), { expect, opts: { ...reachOpts, slips: slipsIn } }));
  console.log(`\n== 指のずれ（slips ${slipsIn.length} 件と、顔の点から ${reachOpts.radius}px 以内・${reachOpts.step}px おき）: タップ ${reach.taps}（${Object.entries(reach.reasons).map(([k, v]) => `${k} ${v}`).join('・')}）、色を足した ${reach.coloured}、数えた組 ${reach.distinct}`);
  console.log(`   色の判定で相手側が残るタップ ${reach.leaks.length}（失敗）  ${REF}: タップした人の枠に相手側の点があるタップ ${reach.tapRef.length}`);
  for (const l of reach.leaks.slice(0, 20)) console.log(`   !! ${short(l.name)}(${l.x},${l.y})${l.label ? ` ${l.label}` : ''}: ${l.leaks.slice(0, 4).join(' ')}`);
  for (const l of reach.tapRef.filter((q) => q.label)) console.log(`   ${REF}: ${short(l.name)}(${l.x},${l.y}) ${l.label}: ${l.kept.join(' ')}`);
  summary.reach = { ...reach, leaks: reach.leaks.length, tapRef: reach.tapRef.length };
  if (reach.leaks.length) worstOther = Math.max(worstOther, reach.leaks.length);
  tapRef = Math.max(tapRef, reach.tapRef.length ? 1 : 0);

  // 1 人タップしたときのチームの見つけ方（Task 11a）: 自チームの各人（胴体の点・顔の点）を 1 人ずつ、選ぶ画面と同じ流れで
  // タップする。色の判定で他人が残れば失敗
  const recallRows = await lap('1 人タップの見つけ方（Task 11a）', () => page.evaluate((payload) => window.__teamRecall(payload),
    { expect, faceExpect: expectFace, seeds: teamSeeds(SHIRTS, expect) }));
  console.log('\n== 1 人タップしたときのチームの見つけ方（見つけた = その写真の自チームのうちタップした人を除く。他人 keep = 色の判定で全部の写真。タップした人の枠の他人・くり抜きで他人の顔が見えるのは参考）');
  for (const l of recallLines(recallRows)) console.log(l);
  for (const l of leakLines(recallRows, short)) console.log(l);
  const recallLeaks = recallRows.reduce((a, r) => a + r.leaks.length, 0);
  summary.teamRecall = { summary: recallSummary(recallRows), rows: recallRows };
  if (recallLeaks) worstOther = Math.max(worstOther, recallLeaks);
  tapRef = Math.max(tapRef, ...recallRows.map((r) => r.tapRef.length));

  console.log(`\n合計: どの教え方でも、色の判定で相手側が残る最大 ${worstOther}、記憶の行列の最悪 ${worstMemory}（アプリでは使っていない）、相手側の未検出 ${undetected.length}`);
  console.log(`   ${REF}: くり抜きで他人の顔が見えるようになる最大 ${cutRef}（案ごと・総当たり）、記憶の後 ${cutMemRef}`);
  console.log(`   ${REF}: タップした人の枠に相手側の点がある最大 ${tapRef}（教え方・総当たり・1 人タップ）、指のずれのタップ ${reach.tapRef.length}`);
  summary.worstOther = worstOther;
  summary.tapRef = { cases: tapRef, reach: reach.tapRef.length };
  summary.cutLeakRef = { cases: cutRef, memory: cutMemRef };
  summary.worstMemory = worstMemory;
  if (worstOther || worstMemory || undetected.length) exitCode = 1;

  // ---- モザイクの計画（Task 6e・Task 12 でくり抜きに） ----
  const SWEEP = 'cut-sweep' in flags;
  const fr = await lap('顔の評価', () => page.evaluate(([e, taps, sw]) => window.__faceEval(e, taps, sw), [expectFace, FACE_TAPS, SWEEP]));
  console.log(`\n== くり抜き（${meta.faceDelegate}。チームの色は (1) の案${fr.team.tag} ${fr.team.label}。比べる元は同じ状態をくり抜かない計画）`);
  console.log('   own は「見える（一部）/点の数」（くり抜かない → くり抜く）。other は点の窓（21×21）で 1 割以上見える数。体がぼける子は子の四角の 1 割以上がぼける数');
  const tot = { cutLeak: 0, invCut: 0, inv4: 0, inv5: 0, inv5Checked: 0, inv6: 0, areas: 0, kidsNow: 0, kidsNew: 0, kids: 0 };
  const truthTot = { cutLeak: 0, kidsNow: 0, kidsNew: 0, kids: 0 };
  const faceRows = [];
  for (const n of Object.keys(fr.photos)) {
    const ph = fr.photos[n];
    const cls = (c) => ph.faces.filter((f) => f.cls === c).length;
    console.log(`   ${short(n)} 顔 ${ph.faces.length}（own ${cls('own')}・other ${cls('other')}・不明 ${cls('unknown')}）`);
    for (const [sn, s] of Object.entries(ph.scen)) {
      let line = `     ${sn.padEnd(6)} 残す ${String(s.kept).padStart(2)} くり抜いた ${s.cut}（かけら ${s.pieces}・作らなかった ${s.dropped}・穴の顔 ${s.holeFaces.length}）`;
      const row = { photo: short(n), sn, kept: s.kept, cut: s.cut, pieces: s.pieces, dropped: s.dropped, droppedArea: s.droppedArea, holeFaces: s.holeFaces.length, orphan: s.orphan.length, kids: s.kids };
      if (s.score) {
        const vis = (k) => `${s.score.own.filter((o) => o[k] >= SEEN).length}(${s.score.own.filter((o) => o[k] >= 0.2 && o[k] < SEEN).length})/${s.score.own.length}`;
        const oVis = (k) => s.score.other.filter((o) => o[k] >= 0.1).length;
        Object.assign(row, { ownNow: vis('now'), ownNew: vis('nw'), otherNow: oVis('now'), otherNew: oVis('nw') });
        line += `: own ${row.ownNow} → ${row.ownNew}  other 見える ${row.otherNow}→${row.otherNew}`;
      }
      line += `  体がぼける子 ${s.kids.now}→${s.kids.nw}/${s.kids.total}（子の形で ${s.kids.shapeNow}→${s.kids.shapeNew}）  くり抜きで見えた他人 ${s.cutLeak.length}  形の外で見えた画素 ${s.invCut}  不変4 ${s.inv4.length}  タップでぼかす ${s.tapHide.bad.length}/${s.tapHide.checked}`;
      if (s.areas) line += `  囲んだ範囲 ${s.areas}（［ぼかす］の中の違反 ${s.inv6.length}）`;
      if (s.orphan.length) line += `  四角なしを隠す ${s.orphan.map((i) => `(${ph.faces[i].c})`).join(' ')}`;
      console.log(line);
      for (const v of s.cutLeak) console.log(`       ${REF}: くり抜きで他人の顔 (${v.point}) が見える: 狭い窓 ${v.narrow.join('→')}・点の強さ ${v.center.join('→')}`);
      if (s.invCut) console.log(`       !! 自動のモザイクがぼかさない人の形の外で見えた画素 ${s.invCut}（例 ${s.invCutAt.map((q) => `(${q})`).join(' ')}）`);
      for (const v of s.inv4) console.log(`       !! 不変4 own (${v.point}) ${v.now.toFixed(2)}→${v.nw.toFixed(2)}`);
      for (const v of s.tapHide.bad) console.log(`       !! 不変5 #${v.id} をタップでぼかしても顔 (${v.c}) の強さ ${v.str}（くり抜かない計画 ${v.base}）`);
      for (const v of s.inv6) console.log(`       !! 不変6 囲んでぼかした範囲 #${v.id} (${v.rect}) の中で強さ 1 でない画素 ${v.pixels}`);
      Object.assign(row, { cutLeak: s.cutLeak.length, invCut: s.invCut, inv4: s.inv4.length, inv5: s.tapHide.bad.length, inv5Checked: s.tapHide.checked, inv6: s.inv6.length, areas: s.areas });
      tot.cutLeak += s.cutLeak.length;
      tot.invCut += s.invCut;
      tot.inv4 += s.inv4.length;
      tot.inv6 += s.inv6.length;
      tot.areas += s.areas;
      tot.inv5 += s.tapHide.bad.length;
      tot.inv5Checked += s.tapHide.checked;
      const addKids = (t) => { t.kidsNow += s.kids.now; t.kidsNew += s.kids.nw; t.kids += s.kids.total; t.shapeNow = (t.shapeNow ?? 0) + s.kids.shapeNow; t.shapeNew = (t.shapeNew ?? 0) + s.kids.shapeNew; };
      if (sn === 'auto') addKids(tot);
      if (sn === 'truth') { truthTot.cutLeak += s.cutLeak.length; addKids(truthTot); }
      faceRows.push(row);
    }
  }
  // 名指し: 点ごとに、どの判定でもくり抜きで見えるようにならない（狭い窓・点）。重複枠の子は 1 枠だけでも見える。
  // 他人の点（otherNoMore）は、くり抜きで他人が見えるかの確かめなので、Task 12b の方針の変更で参考にする（namedCutRef に
  // 数えて表示し、終了コードには使わない）。点が無いのは今までどおり失敗
  const named = [];
  let namedBad = 0, namedCutRef = 0, namedKnown = 0;
  const idxOf = (list, x, y) => (list ?? []).findIndex(([a, b]) => a === x && b === y);
  for (const [n, x, y] of NAMED.otherNoMore) {
    const i = idxOf(expectFace[n]?.other, x, y);
    if (i < 0) { named.push(`!! ${short(n)} (${x},${y}) が点に無い`); namedBad++; continue; }
    const parts = Object.entries(fr.photos[n].scen).map(([sn, s]) => {
      const o = s.score.other[i];
      const bad = s.cutLeak.some((v) => v.point[0] === x && v.point[1] === y);
      if (bad) namedCutRef++;
      return `${bad ? '参考 見える ' : ''}${sn} ${o.now.toFixed(2)}→${o.nw.toFixed(2)}`;
    });
    named.push(`${short(n)} (${x},${y}): ${parts.join(' / ')}`);
  }
  for (const [n, x, y] of NAMED.dupOwn) {
    const i = idxOf(expectFace[n]?.own, x, y);
    if (i < 0) { named.push(`!! ${short(n)} (${x},${y}) が点に無い`); namedBad++; continue; }
    const s = fr.photos[n].scen;
    const o = s.single.score.own[i];
    // 既知の例外（--known の "named"）: 写真・点・delegate・倍率・種類が一致し、値が下限以上のときだけ許す
    const ex = o.nw < SEEN ? KNOWN_NAMED.find((k) => k.kind === 'dupOwn' && k.name === n && sc(k.x) === x && sc(k.y) === y &&
      k.delegate === meta.delegate && !!k.scaled === (SCALE !== 1) && o.nw >= k.min) : null;
    const bad = o.nw < SEEN && !ex;
    if (bad) namedBad++;
    if (ex) namedKnown++;
    named.push(`${bad ? '!! ' : ex ? '既知の例外 ' : ''}${short(n)} 重複枠 (${x},${y}) 1 枠だけ ${o.now.toFixed(2)}→${o.nw.toFixed(2)}（正解 ${s.truth.score.own[i].nw.toFixed(2)}、(1)A ${s.auto.score.own[i].nw.toFixed(2)}）${ex ? `（下限 ${ex.min}。${ex.why}）` : ''}`);
  }
  console.log(`   名指し:\n     ${named.join('\n     ')}`);
  console.log(`   合計: ぼかさない人の形の外で見えた画素 ${tot.invCut}  不変4 ${tot.inv4}  不変5（タップでぼかした人の顔の強さ ≥ 0.9）${tot.inv5}/${tot.inv5Checked}  不変6（利用者の［ぼかす］の範囲の中は必ずぼかす）${tot.inv6}（囲んだ範囲 ${tot.areas}）  名指しの違反 ${namedBad}（既知の例外 ${namedKnown}）`);
  console.log(`   ${REF}: くり抜きで見えるようになった他人の顔 ${tot.cutLeak}（うち正解の状態 ${truthTot.cutLeak}）  名指しの他人の点がくり抜きで見える ${namedCutRef}`);
  console.log(`   体がぼける子（子の四角の 1 割以上）: (1)A ${tot.kidsNow}→${tot.kidsNew}/${tot.kids}  正解の状態 ${truthTot.kidsNow}→${truthTot.kidsNew}/${truthTot.kids}。子の形（頭の横を除く）で数えると (1)A ${tot.shapeNow}→${tot.shapeNew}・正解の状態 ${truthTot.shapeNow}→${truthTot.shapeNew}（くり抜かない → くり抜く。参考）`);
  // × と外枠を広げる判定（Task 9 fix round 1・Task 12）。消したモザイクの範囲の外で新しく見える画素が 1 つでもあれば失敗
  const bx = { checked: 0, merged: 0, leaks: 0, spans: 0, inside: 0 };
  console.log('\n== モザイクの × と外枠を広げる（監督・コーチのタップの点のモザイクと、まとめたモザイクの 1 つ）');
  for (const n of Object.keys(fr.photos)) {
    const b = fr.photos[n].boxX;
    if (!b) continue;
    bx.checked += b.checked.length;
    bx.merged += b.merged;
    bx.leaks += b.leaks.length;
    bx.spans += b.spans.length;
    bx.inside += b.inside.length;
    console.log(`   ${short(n)} まとめた四角 ${b.merged}  確かめた ${b.checked.map((c) => `#${c.id}(${c.why}・${c.op}・枠 ${c.members})`).join(' ') || 'なし'}  消したモザイクの外で見えた ${b.leaks.length}  2 人にまたがる ${b.spans.length}  参考: 消したモザイクの中で見えた他人の点 ${b.inside.length}`);
    for (const v of b.inside) console.log(`       参考 #${v.id}（${v.why}・${v.op}）で他人 (${v.point}) 狭い窓 ${v.narrow.join('→')}（利用者が消した範囲の中）`);
    for (const v of b.leaks) console.log(`       !! #${v.id}（${v.why}・${v.op}）で、消したモザイクの外の ${v.outside} 画素が見えるようになった（例 ${v.at.map((q) => `(${q})`).join(' ')}）`);
    for (const v of b.spans) console.log(`       !! まとめた四角 #${v.id}（枠 ${v.ids.join(',')}、${v.rect}）が 2 人の正解の人にまたがる`);
  }
  console.log(`   合計: 確かめた ${bx.checked}（× と広げる）・まとめた四角 ${bx.merged}  消したモザイクの外で見えた ${bx.leaks}  2 人にまたがる ${bx.spans}  参考: 消したモザイクの中で見えた他人の点 ${bx.inside}`);
  // --crop=<写真名>:<四角の id>:<x>:<y>: その四角を × で消す前と後の、点のまわり 80 四方の仕上がり（目視用。数字には使わない）
  if (flags.crop) {
    const [cn, cid, cx, cy] = String(flags.crop).split(':');
    const r = await page.evaluate(([n, i, x, y]) => window.__boxRemovalCrop(n, i, x, y, 40), [cn, Number(cid), Number(cx), Number(cy)]);
    for (const k of ['before', 'after']) await writeFile(join(outDir, `crop-${short(cn)}-${cx}-${cy}-${k}.png`), Buffer.from(r[k].split(',')[1], 'base64'));
    console.log(`   目視用: ${short(cn)} #${cid} の × の前後 (${cx},${cy}) → crop-${short(cn)}-${cx}-${cy}-{before,after}.png（消えた ${r.removed}）`);
  }
  summary.faces = { team: fr.team, rows: faceRows, totals: tot, truthTotals: truthTot, named, namedBad, namedCutRef, namedKnown, photos: fr.photos, boxRemoval: bx };
  if (SWEEP) summary.faces.sweep = printCutSweep(fr.photos);
  // くり抜きで他人が見える数（tot.cutLeak・namedCutRef）は参考（Task 12b の方針の変更）
  if (tot.invCut || tot.inv4 || tot.inv5 || tot.inv6 || namedBad || bx.leaks || bx.spans) exitCode = 1;
  if (cdp) await writeFile(flags.profile, JSON.stringify((await cdp.send('Profiler.stop')).profile));
  // 目視用の画像は --images のときだけ（数字には使わない。4032 幅では 1 回 20 秒ほどかかる）
  if ('images' in flags) {
    await lap('画像の書き出し（くり抜き）', async () => {
      for (const n of Object.keys(fr.photos)) {
        for (const sn of ['auto', 'truth']) {
          const u = await page.evaluate(([x, s]) => window.__drawCuts(x, s), [n, sn]);
          if (!u) continue;
          await writeFile(join(outDir, `cuts-${short(n)}-${sn}.png`), Buffer.from(u.png.split(',')[1], 'base64'));
          console.log(`   画像 cuts-${short(n)}-${sn}.png: くり抜いたモザイク ${u.cut}`);
        }
      }
    });

    await lap('画像の書き出し（枠付き）', async () => {
      for (const [sn, tag, label] of draws) {
        const pngs = await page.evaluate(([s, t, e]) => window.__drawScenario(s, t, e), [sn, tag, expect]);
        for (const [n, url] of Object.entries(pngs)) await writeFile(join(outDir, `${label}-${tag}-${short(n)}.png`), Buffer.from(url.split(',')[1], 'base64'));
      }
    });
  } else {
    console.log('   画像（枠付き・cuts-<写真>-<判定>.png）は書き出していない（--images で書き出す）');
  }

  // 検出器を close() してから待つ。MediaPipe の利用ログは close() のときと 60 秒ごとに送られる仕組みなので、
  // close() 後に外部への通信（止めたもの・CSP で拒否されたもの）が 0 件であることを確かめる
  if (!noDetector) {
    await lap('close() 後の通信の確認（3 秒待つ）', async () => {
      await page.evaluate(() => window.__closeDetector());
      await page.waitForTimeout(3000);
    });
  }
  const cspViolations = await page.evaluate(() => window.__cspViolations);
  const foreign = requests.filter((r) => !r.url.startsWith(origin + '/') && !r.url.startsWith('data:'));
  const bad = requests.filter((r) => r.status !== 200 && !r.url.startsWith('data:'));
  console.log(`\n通信（${noDetector ? '--quick で検出器を読み込んでいない。close() 後の確かめは省いた' : 'close() 後 3 秒まで'}）:${requests.length} 件、同一オリジン以外 ${foreign.length} 件、止めた外部通信 ${blocked.length} 件、CSP 違反 ${cspViolations.length} 件、200 以外 ${bad.length} 件`);
  for (const r of [...foreign, ...bad]) console.log(`  ${r.status} ${r.url}`);
  for (const b of blocked) console.log(`  !! 外部通信を止めた: ${b}`);
  for (const v of cspViolations) console.log(`  !! CSP 違反: ${v}`);
  summary.network = { requests: requests.length, foreign: foreign.length, blocked, cspViolations };
  if (foreign.length || blocked.length || cspViolations.length) exitCode = 1;

  // --quick の結果は全部の評価の result.json と取り違えないよう、別の名前にする
  const resultFile = QUICK ? 'result-quick.json' : 'result.json';
  await writeFile(join(outDir, resultFile), JSON.stringify(summary, null, 1));
  if (QUICK) console.log(`\n!! --quick: 省いたもの（全部の評価ではない）:\n   - ${quickSkipped.join('\n   - ')}`);
  const totalMs = performance.now() - T_START;
  console.log(`\n== 時間の内訳（合計 ${(totalMs / 1000).toFixed(1)} 秒。timing.json にも保存）`);
  for (const t of timing) console.log(`   ${t.label}: ${(t.ms / 1000).toFixed(1)} 秒`);
  await writeFile(join(outDir, 'timing.json'), JSON.stringify({ totalMs, quick: QUICK, cache: useCache ? cacheInfo : 'off', cacheSaved, phases: timing }, null, 1));
  console.log(`\n保存先: ${outDir}（${resultFile}）`);
} catch (e) {
  // 中断で Chrome を閉じたことによる失敗は、止める側（上の signal の扱い）に任せる
  if (!stopping) console.error(e);
  exitCode = 1;
} finally {
  // 中断中は、止める側が Chrome を閉じ終えてから終わる（ここで先に終わると Chrome が残る）
  if (stopping) await new Promise(() => {});
  if (browser) await browser.close().catch(() => {});
  server.close();
  server.closeAllConnections?.();
}
process.exit(exitCode);
