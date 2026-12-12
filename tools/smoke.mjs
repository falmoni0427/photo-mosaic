// 画面の通しのスモークテスト。iPhone 相当の表示（viewport・タッチ）の headless Chrome で index.html を開き、
// ブラウザの canvas で作った合成画像（実在の写真は使わない）で次を確かめる。
//   1. EXIF Orientation=6 の JPEG が正しい向き（縦長・目印の赤帯が上）で表示される
//   2. 8064×6048 の JPEG でも保存まで終わり、書き出しが 16,000,000 画素以下
//   2b. 縦向きの 48MP（Orientation=6）も向きを直して上限の大きさで読む（縮めながら読む。最終レビュー M6）
//   3. ?nodetector=1 で案内が出て、なぞって囲む（すぐぼかす）→ 保存まで終わる
//   4. 保存はすぐ保存する（ぼかさない人がいても顔の確認シートは無い。Task 9）。保存の連打で 2 回保存しない
//   6. モザイクをかけない人を選ぶ画面（Task 11b）: 文言、タップ前は写真だけ、1 人タップで同じユニフォームの人も明るく（ほかは
//      注視と同じ暗さ）、人数、明るい人のタップで外す、人のいない所のお知らせ、［モザイクを確認］で直接編集画面（残す人＝明るい人）・色の保存
//   7. 編集画面のふだん（Task 9・10・12）: 写真のすぐ下の横いっぱいの［✋｜▢］（アイコンだけ）、案内 2 行、［＋ モザイクを足す］、
//      いちばん下［↶ 取り消し］［元の写真］［保存］。写真に枠を 1 本も描かない。モザイクのタップでその注視に入る: その形だけに白い線と
//      大きさ変更の印、外側は暗く、同じ段が［◀「モザイク N / M」▶］、案内は 1 行目だけ変わり、足すボタンの所が［モザイクを消す］、
//      いちばん下は［↶ 取り消し］［仕上がり｜元の写真］［閉じる］（左右と真ん中の枠はふだんと同じ位置・大きさ。Task 11b）。
//      ぼかしの無い人のタップは何もしない
//   11. 注視（Task 10）: なぞって囲む → すぐぼかして注視 → 注視の間の中・印のタップは何もしない、外のタップはふだんに戻る
//       （ほかのモザイクには移らない）→［閉じる］でふだん → タップで注視 →
//       ◀▶ は面積の大きい順 → 中をなぞって移動 → 四隅の印で大きさ・縦に長い四角の辺の中央の印で幅だけ（どれも閉じて取り消しで
//       戻る）→［モザイクを消す］→ アプリ内の確認 → 消す → 次のモザイクの注視。自動の四角を消すとその人をぼかさない（removed）に、
//       移動は自動のモザイク（moved）に置き換える（取り消し 1 回で戻る）。印の押せる範囲のタップ・小さいなぞりはタップ。
//       ［＋ モザイクを足す］は見えている範囲の中央に幅 1/5・縦横比 1:2.4 を足して注視
//   11g. 動かしている指を残したまま［閉じる］［モザイクを消す］を押しても、離したときに前のモザイクを動かさない（最終レビュー M2）
//   11h. 顔だけの小さなモザイク（?fakepeople=gone。2 割未満で作らなかった相手の顔）: 注視の枠は顔の四角に出て、少し動かすと
//        顔の四角の大きさの囲んだモザイクになり、隣のぼかさない子はくっきりのまま。取り消しで戻る（2026-12-09）
//   12. ［元の写真］: 押している間だけ、ぼかしの無い写真を見せ、選んでいる枠を隠す。離すと戻る。［仕上がり］（注視だけ）は
//       押している間だけ全部のモザイク（外側を暗くしない・枠を隠す）
//   16. よくある直し方: 重なってぼけた手前の人の顔は、モザイクを選んで消すと、重なった後ろの人のモザイクの注視に自動で移る
//       （知らせの文は出さない）。それも消し、後ろの人の顔を指で囲み直すと、手前の人の顔だけが見える
//   17. iPhone SE の大きさ: 写真のすぐ下の段・案内・お知らせ・足す／消すボタンが写真にも下のボタンにも重ならず、ふだんと注視で
//       写真の面が動かない
//   18. 自分で囲む（Task 10）: はじめの画面の右のパネル → 写真 → すぐ編集画面（自動のぼかし 0・切り替えは ▢）。ページを開いたとき
//       もこの道でも検出器を読み込まない。ぼかしの無い保存の確認、［＋ モザイクを足す］で足して保存。［<］ではじめの画面へ
//   19. 1 本指の切り替え（Task 12）: ✋ のなぞりは写真を動かし（拡大中）、タップはモザイクの注視。▢ のなぞりは囲む。注視では
//       モザイクの外のなぞりで写真が動く。◀▶ で見えていないモザイクへ写真を動かす。写真を変えても切り替えは保つ
//   お知らせ（編集画面・選ぶ画面）は写真の上に重ならない（7・6）
//   8. 写真を選ぶたびに選ぶ画面。色は次回に引き継がずタップから始める（以前の版が保存した色は消す）、人がいない写真は
//      選ぶ画面を出さず、次に人がいる写真へ移ったときに出す（最終レビュー I2）
//   9. 色を見分けに使えない人（別の色の服 2）もタップすれば残す（色は足さない・案内なし）。黒の人は同じ服の色として足す
//   10. 色を見分けに使える人がいなくても、タップした人だけを残して編集画面へ（色なし）
//   13. 顔の守り（Task 6e。?fakepeople=overlap の合成の人と顔）: 後ろの人と重なる自チームの子の顔は表示でも保存でも見える
//   14. 検出器（人のモデル）を読み込めないとき、はじめの写真も 2 枚目も選ぶ画面を出さずに編集画面へ（「準備に失敗」の案内）。
//       ぼかす範囲の無い保存はアプリ内の確認をはさむ（開いた直後の［保存する］は受け付けない）。
//       読めるようにして写真を選び直すと読み直す。編集した後の
//       「はじめの画面に戻る」もアプリ内の確認（最終レビュー I1・M12）
//   15. GPU で検出器を作れない端末では、人の検出器も顔の検出器も CPU で作り直す（同梱の MediaPipe の作る関数を包んで
//       GPU を失敗させる）
//   20. 写真の一覧を開いている間は先読みだけ。選ばずに閉じても待ち表示を出さない。
//   20b. 遅い検出器で写真選択から約 0.5 秒以内に待ち表示。20 秒で案内を足す。検出の前に文言を変え、
//        タイルの合間にブラウザーに処理を返し、終了時に案内を隠す。
//   20c. 本体の読み込みが終わるまでは写真を選ぶボタンが無効。終われば写真の一覧を開ける。
//   22. アプリの中のブラウザ（2026-12-10）: 見えている高さ（visualViewport）がページの枠より短いスマホで、画面が見えている高さに
//       収まり、写真の面の 1 本指・2 本指・枠の印、上のバー・下のボタンから始めたなぞりでページがスクロールしない。見えている高さが
//       変わると合わせ直す。LINE の UA なら openExternalBrowser=1 を付けて 1 回だけ開き直し（本体の main.js は読まない）、付いていれば開き直さない
//   5. 自動で［写真を選ぶ］を押すと wasm とモデルを先読みする。検出器を動かしても（close() の後も）外部への通信が 0 件
//   全体を通して、同じオリジン以外への通信と CSP 違反が 0 件であること。
// 合成画像と画面の写しは outDir（リポジトリの外）に置く。
//
// 使い方: node tools/smoke.mjs <outDir> [--only 4,11c,19]
//   --only: 名前の先頭の番号（「11c.」の 11c）が一致する項目だけを動かす（17 は 3 機種まとめて）。合成画像は毎回作る。
//   付けなければ全部。どの項目にも当たらない番号があれば失敗にする（打ち間違いで 0 項目のまま OK にしない）
import { chromium, devices } from 'playwright-core';
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './serve.mjs';

const MAX_PIXELS = 16_000_000;
const args = process.argv.slice(2);
let only = null;
const rest = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--only') only = args[++i] ?? '';
  else if (a.startsWith('--only=')) only = a.slice('--only='.length);
  else rest.push(a);
}
const onlyIds = only === null ? null : new Set(only.split(',').map((s) => s.trim()).filter(Boolean));
const outDir = rest[0];
if (!outDir || (onlyIds && !onlyIds.size)) {
  console.error('usage: node tools/smoke.mjs <outDir> [--only 4,11c,19]');
  process.exit(2);
}
await mkdir(outDir, { recursive: true });

// 共有シートの代わり: 渡されたファイルの大きさを測って記録する。CSP 違反も記録する
const INIT = () => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  window.__shared = [];
  window.__sharedFiles = [];   // 保存した画像の画素を確かめるため（13）
  window.__shareCalls = 0;     // 共有シートを開いた回数（終わる前に数える。4）
  window.__holdShare = null;   // Promise を入れると、共有シートを閉じるまでの間をそれが終わるまで延ばす（4）
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: async ({ files }) => {
      window.__shareCalls++;
      if (window.__holdShare) await window.__holdShare;
      const f = files[0];
      window.__sharedFiles.push(f);
      const bmp = await createImageBitmap(f);
      window.__shared.push({ name: f.name, type: f.type, size: f.size, w: bmp.width, h: bmp.height });
      bmp.close();
    },
  });
};

// ブラウザの中で合成画像を作り、base64 で返す（fetch は CSP で blob:/data: に使えないので FileReader）
async function makeImages(page) {
  return page.evaluate(async () => {
    const toB64 = (blob) => new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result.split(',')[1]);
      r.readAsDataURL(blob);
    });
    const jpeg = (c, q = 0.9) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
    const scene = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#3b5d4a'); grad.addColorStop(1, '#b57a43');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e9e4d8';
      for (let i = 0; i < 6; i++) g.fillRect((w / 6) * i + w / 30, h * 0.3, w / 15, h * 0.4);
      return c;
    };

    // 1. 横長の画素（600×400）。左端に赤帯 → Orientation=6（時計回りに 90 度回して表示）で上端に来る
    const o = scene(600, 400);
    const og = o.getContext('2d');
    og.fillStyle = '#ff0000';
    og.fillRect(0, 0, 60, 400);
    const raw = new Uint8Array(await (await jpeg(o)).arrayBuffer());
    // APP1 (Exif, big endian): IFD0 に Orientation (0x0112, SHORT) = 6 の 1 項目だけ
    const app1 = new Uint8Array([
      0xff, 0xe1, 0x00, 0x22,
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
      0x00, 0x01,
      0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ]);
    const rotate6 = (bytes) => {
      const out = new Uint8Array(bytes.length + app1.length);
      out.set(bytes.subarray(0, 2), 0);            // SOI の直後に入れる
      out.set(app1, 2);
      out.set(bytes.subarray(2), 2 + app1.length);
      return out;
    };
    const rotated = rotate6(raw);

    const big = scene(8064, 6048);
    const plain = scene(1200, 900);
    // 2b. 縦向きの iPhone の写真と同じく、8064×6048 の画素に Orientation=6（左端の赤帯が上に来る）
    const br = scene(8064, 6048);
    const brg = br.getContext('2d');
    brg.fillStyle = '#ff0000';
    brg.fillRect(0, 0, 800, 6048);
    const bigRot = rotate6(new Uint8Array(await (await jpeg(br, 0.8)).arrayBuffer()));
    return {
      orient: await toB64(new Blob([rotated], { type: 'image/jpeg' })),
      bigRot: await toB64(new Blob([bigRot], { type: 'image/jpeg' })),
      big: await toB64(await jpeg(big, 0.8)),
      plain: await toB64(await jpeg(plain)),
    };
  });
}

const server = await startServer(0, outDir);
const origin = `http://127.0.0.1:${server.address().port}`;
const foreign = [];
const csp = [];
const results = [];
let browser;
const ran = new Set();   // --only で動かした項目の番号

async function check(name, fn) {
  const id = name.split('.')[0];
  if (onlyIds && !onlyIds.has(id)) return;
  ran.add(id);
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`OK  ${name}${detail ? `（${detail}）` : ''}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`NG  ${name}: ${e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  await context.addInitScript(INIT);
  // 同じオリジン以外への通信は止めて記録する
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    foreign.push(`${route.request().method()} ${url}`);
    return route.abort();
  });

  async function openApp(query) {
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.log(`  [page error] ${m.text()}`); });
    page.on('pageerror', (e) => console.log(`  [page exception] ${e.message}`));
    await page.goto(`${origin}/index.html${query}`);
    return page;
  }
  async function closePage(page) {
    csp.push(...(await page.evaluate(() => window.__csp).catch(() => [])));
    await page.close();
  }
  const screen = (page) => page.evaluate(() => window.__mosaic.screen());
  const waitScreen = (page, names, timeout = 60_000) =>
    page.waitForFunction((n) => n.includes(window.__mosaic?.screen()), names, { timeout, polling: 100 });
  async function continueSetup(page, timeout) {
    await waitScreen(page, ['setup'], timeout);
    await page.click('#setup-next');
    await waitScreen(page, ['editor'], timeout);
  }
  // 人が見つからなかった・検出に失敗した写真から始めたとき: 選ぶ画面を出さずに編集画面へ（最終レビュー I2）
  async function expectEditor(page, timeout) {
    await waitScreen(page, ['editor', 'setup'], timeout);
    assert((await screen(page)) === 'editor', `人がいない写真で選ぶ画面が出た: ${await screen(page)}`);
  }
  // 指でなぞる（タッチの Pointer Events を出す）
  async function touchDrag(page, from, to) {
    const cdp = await context.newCDPSession(page);
    const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
    for (let i = 1; i <= 8; i++) {
      const p = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(p) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  // 2 本指で広げる（拡大）。c を中心に、指の間を d0 から d1 へ
  async function pinch(page, c, d0, d1) {
    const cdp = await context.newCDPSession(page);
    const pts = (d) => [{ x: c.x - d / 2, y: c.y, id: 11 }, { x: c.x + d / 2, y: c.y, id: 12 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + ((d1 - d0) * i) / 8) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  const waitShared = (page, n, timeout = 120_000) =>
    page.waitForFunction((k) => window.__shared.length >= k, n, { timeout, polling: 200 });
  // ふだんの 1 本指の切り替え（Task 12）: 'pan'（✋）| 'draw'（▢）にする
  async function setMode(page, m) {
    if ((await page.evaluate(() => window.__mosaic.mode())) === m) return;
    await page.click(m === 'draw' ? '#ed-mode-draw' : '#ed-mode-pan');
    await page.waitForFunction((k) => window.__mosaic.mode() === k, m, { timeout: 5000, polling: 50 });
  }
  // なぞって囲む（Task 9: すぐぼかして、足した四角を選んだ状態になる）。足した四角の id を返す。囲むときは ▢ にする（Task 12）
  // 座標は写真に対する割合（写真の面の余白ではなく写真の上をなぞる）
  // なぞる 2 点が写真の面の外（注視の自動の拡大（2026-12-09）で拡大したまま）なら、2 本指で縮めて全体を見せてからなぞる
  async function drawBox(page, fx0, fy0, fx1, fy1) {
    await setMode(page, 'draw');
    const ends = () => page.evaluate(([x0, y0, x1, y1]) => {
      const s = window.__mosaic.photoSize();
      const r = document.querySelector('#editor-stage canvas').getBoundingClientRect();
      const p = [window.__mosaic.imageToClient(s.w * x0, s.h * y0), window.__mosaic.imageToClient(s.w * x1, s.h * y1)];
      return { p, inside: p.every((q) => q.x >= r.left && q.x <= r.right && q.y >= r.top && q.y <= r.bottom), c: { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 } };
    }, [fx0, fy0, fx1, fy1]);
    let e = await ends();
    for (let i = 0; i < 3 && !e.inside; i++) { await pinch(page, e.c, 240, 30); e = await ends(); }
    const [a, b] = e.p;
    const id = await page.evaluate(() => window.__mosaic.state().nextId);
    await touchDrag(page, a, b);
    await page.waitForFunction((k) => window.__mosaic.selectedArea() === k, id, { timeout: 5000, polling: 50 });
    return id;
  }
  const text = (page, sel) => page.locator(sel).innerText();
  // アプリ内の確認の［ok］を押す。開いた直後（0.6 秒）は受け付けないので少し待つ
  async function confirmOk(page) {
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(700);
    await page.click('#area-dialog-ok');
    await page.locator('#area-dialog').waitFor({ state: 'hidden', timeout: 5000 });
  }
  // 写真の面（canvas）の上の、選んだ四角の枠と印の色（白。render.js。fix round 2）の画素の数。合成画像には真っ白な所が無い
  const frameMarks = (page) => page.evaluate(() => {
    const c = document.querySelector('#editor-stage canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] >= 250 && d[i + 1] >= 250 && d[i + 2] >= 250) n++;
    }
    return n;
  });
  // 選んでいる四角の大きさ変更の印（画面の座標。押せる範囲も）。選んでいなければ null
  const ctrlOf = (page) => page.evaluate(() => window.__mosaic.controls());
  // 写真の上に × を出さない（fix round 2）
  const noPhotoX = async (page) => assert((await page.locator('.area-x, .area-handle, #stage-overlay').count()) === 0, '写真の上に × か丸が残っている');
  // 注視を［閉じる］でふだんに戻る（取り消し・保存はふだんだけ）
  async function closeFocus(page) {
    await page.click('#ed-close');
    await page.waitForFunction(() => window.__mosaic.selectedArea() === null, null, { timeout: 5000, polling: 50 });
  }
  // 取り消し（Task 11b: 注視でも押せる）。戻した直後に注視しているモザイク（ふだんなら null）を返し、注視ならふだんに戻る
  async function undoOnce(page) {
    await page.click('#ed-undo');
    const now = await page.evaluate(() => window.__mosaic.selectedArea());
    if (now !== null) await closeFocus(page);
    return now;
  }
  // いちばん下の列の見えているボタン（左から。hidden・visibility で隠したものは除く）
  const footVisible = (page) => page.evaluate(() => [...document.querySelectorAll('.foot button')]
    .filter((b) => !b.hidden && getComputedStyle(b).visibility !== 'hidden' && b.getClientRects().length)
    .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, label: b.innerText.trim(), box: { x: r.x, y: r.y, width: r.width, height: r.height } }; })
    .sort((a, b) => a.box.x - b.box.x));
  // 列の 3 つの場所（左のボタン・真ん中の枠・右の場所）の位置と大きさ
  const footSlots = (page) => page.evaluate(() => ['#ed-undo', '#ed-compare', '.foot-end']
    .map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }).join('|'));
  // ［モザイクを消す］→ 確認 →［消す］
  async function removeSelected(page) {
    await page.locator('#ed-remove').waitFor({ state: 'visible', timeout: 5000 });
    await page.click('#ed-remove');
    await confirmOk(page);
  }
  // 写真の座標（割合）の、写真の面（canvas）に出ている画素
  const shownPixel = (page, fx, fy) => page.evaluate(([x, y]) => {
    const c = document.querySelector('#editor-stage canvas');
    const s = window.__mosaic.photoSize();
    const p = window.__mosaic.imageToClient(s.w * x, s.h * y);
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    return [...c.getContext('2d').getImageData(Math.round((p.x - r.left) * k), Math.round((p.y - r.top) * k), 1, 1).data];
  }, [fx, fy]);
  const boxesOf = (page) => page.evaluate(() => window.__mosaic.boxes());
  const selected = (page) => page.evaluate(() => window.__mosaic.selectedArea());
  // 要素を指で押したままにする（離す関数を返す）
  async function touchHold(page, sel) {
    const b = await page.locator(sel).boundingBox();
    const p = [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 7 }];
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p });
    return async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    };
  }
  const regionsOf = (page, kind) => page.evaluate((k) => window.__mosaic.state().regions.filter((r) => r.kind === k).length, kind);
  const keptCount = (page) => page.evaluate(() => window.__mosaic.state().regions.filter((r) => r.kind === 'person' && !r.hide).length);
  // 2 つの要素が画面の上で重ならない（お知らせ・案内を写真の上に重ねない。Task 8b）
  async function noOverlap(page, a, b) {
    const A = await page.locator(a).boundingBox(), B = await page.locator(b).boundingBox();
    assert(A && B, `${a} か ${b} が見えない`);
    const over = Math.min(A.x + A.width, B.x + B.width) > Math.max(A.x, B.x) && Math.min(A.y + A.height, B.y + B.height) > Math.max(A.y, B.y);
    assert(!over, `${a} が ${b} に重なる`);
  }
  // 写真の面の位置と大きさが変わっていない（お知らせが出ても写真が動かない）
  async function sameStage(page, sel, before, msg) {
    const now = await page.locator(sel).boundingBox();
    assert(Math.abs(now.y - before.y) < 1 && Math.abs(now.height - before.height) < 1, `${msg} (${Math.round(before.height)} → ${Math.round(now.height)})`);
  }
  // 写真の座標（割合）→ 画面の座標
  const imagePoint = (page, fx, fy) => page.evaluate(([x, y]) => {
    const s = window.__mosaic.photoSize();
    return window.__mosaic.imageToClient(s.w * x, s.h * y);
  }, [fx, fy]);
  // 要素の中心を指でタップ（× と四隅の丸は見た目だけの要素で、当たりは写真の面で見るので、座標でタップする）
  async function tapCenter(page, sel) {
    const b = await page.locator(sel).first().boundingBox();
    assert(b, `${sel} が無い`);
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  }
  const centerOf = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const areas = (page) => page.evaluate(() => window.__mosaic.state().regions.filter((r) => r.kind === 'added' || r.kind === 'keep').map((r) => ({ id: r.id, kind: r.kind, rect: r.rect })));
  const waitBlur = (page) => page.waitForFunction(() => window.__mosaic.blurReady(), null, { timeout: 20_000, polling: 50 });
  // 注視で選んだモザイクの印を from → to になぞって離し、離した直後の 1 回目の描画を見る（2026-12-09。iPhone で、離した後に
  // 白い枠とぼけた所がずれて、枠の中に元の写真が見えた）。old: なぞる前の外枠（写真の座標）。広げた所（old の右の辺から新しい
  // 右の辺まで）の点のうち、ぼかした絵と元の写真の差がはっきりある点（checked）で、写真の面に元の写真が出ている点（plain）を数える。
  // ready: その描画の時点で、ぼかした絵がいまの状態に追いついているか
  // inner: 新しい右の辺から内側へ、この幅（写真の画素）は見ない（白い線とその影の所）
  async function peekAfterRelease(page, from, to, old, inner = 2) {
    await page.evaluate(([o, inner]) => {
      window.__peek = null;
      // 写真の面の pointerup（離した → 状態を変えて描画を頼む）の後に頼むので、その描画の直後に呼ばれる
      window.addEventListener('pointerup', () => requestAnimationFrame(() => (function peek(first) {
        const M = window.__mosaic, s = M.photoSize();
        // 離した後、ぼかしが約 0.2 秒かけて現れる間は待つ（2026-12-09）。ready は最初の描画の時点のもの
        if (first) window.__peekReady = M.blurReady();
        if (M.fading()) { requestAnimationFrame(() => peek(false)); return; }
        const box = M.boxes().find((b) => b.id === M.selectedArea());
        const c = document.querySelector('#editor-stage canvas'), r = c.getBoundingClientRect(), k = c.width / r.width;
        const g = c.getContext('2d');
        const d = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
        const b = { x0: o.x + o.w + 2, x1: box.rect.x + box.rect.w - inner, y0: box.rect.y + 4, y1: box.rect.y + box.rect.h - 4 };
        let checked = 0, plain = 0;
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 12; j++) {
            const x = b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / 6, y = b.y0 + ((b.y1 - b.y0) * (j + 0.5)) / 12;
            const base = M.previewPixel(x / s.w, y / s.h), out = M.outputPixel(x / s.w, y / s.h);
            if (d(base, out) < 30) continue;
            const p = M.imageToClient(x, y);
            const cx = Math.round((p.x - r.left) * k), cy = Math.round((p.y - r.top) * k);
            if (cx < 0 || cy < 0 || cx >= c.width || cy >= c.height) continue;   // 拡大して写真の面の外
            const shown = [...g.getImageData(cx, cy, 1, 1).data];
            checked++;
            if (d(shown, base) < d(shown, out)) plain++;
          }
        }
        window.__peek = { ready: window.__peekReady, checked, plain, grown: Math.round(b.x1 - b.x0) };
      })(true)), { once: true });
    }, [old, inner]);
    await touchDrag(page, from, to);
    await page.waitForFunction(() => window.__peek, null, { timeout: 5000, polling: 20 });
    return page.evaluate(() => window.__peek);
  }

  // 合成画像を作る
  const maker = await openApp('?nodetector=1');
  const imgs = await makeImages(maker);
  await closePage(maker);
  const files = {};
  for (const [k, b64] of Object.entries(imgs)) {
    files[k] = join(outDir, `smoke-${k}.jpg`);
    await writeFile(files[k], Buffer.from(b64, 'base64'));
  }

  await check('1. EXIF Orientation=6 を正しい向きで表示する', async () => {
    const page = await openApp('?nodetector=1');
    await page.setInputFiles('#file-input', files.orient);
    await expectEditor(page);
    await waitBlur(page);
    const size = await page.evaluate(() => window.__mosaic.photoSize());
    assert(size.h > size.w, `縦長でない ${size.w}×${size.h}`);
    const top = await page.evaluate(() => window.__mosaic.previewPixel(0.5, 0.04));
    const bottom = await page.evaluate(() => window.__mosaic.previewPixel(0.5, 0.96));
    const red = ([r, g, b]) => r > 180 && g < 90 && b < 90;
    assert(red(top), `上端が赤でない ${top}`);
    assert(!red(bottom), `下端が赤 ${bottom}`);
    // 表示 canvas でも、写真の上端あたりが赤いこと
    const shown = await page.evaluate(() => {
      const c = document.querySelector('#editor-stage canvas');
      const p = window.__mosaic.imageToClient(window.__mosaic.photoSize().w / 2, window.__mosaic.photoSize().h * 0.03);
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      return [...c.getContext('2d').getImageData(Math.round((p.x - r.left) * k), Math.round((p.y - r.top) * k), 1, 1).data];
    });
    assert(red(shown), `表示 canvas の上端が赤でない ${shown}`);
    await page.screenshot({ path: join(outDir, 'smoke-1-orientation.png') });
    await closePage(page);
    return `${size.w}×${size.h}`;
  });

  await check('2. 8064×6048 でも保存でき、書き出しが 16,000,000 画素以下', async () => {
    const page = await openApp('?nodetector=1');
    await page.setInputFiles('#file-input', files.big);
    await expectEditor(page, 120_000);
    const size = await page.evaluate(() => window.__mosaic.photoSize());
    assert(size.w * size.h <= MAX_PIXELS, `読み込みが上限超え ${size.w}×${size.h}`);
    await drawBox(page, 0.3, 0.3, 0.7, 0.6);
    const added = await regionsOf(page, 'added');
    assert(added === 1, `囲んだ範囲が増えていない (${added})`);
    await closeFocus(page);
    await page.click('#ed-save');
    await waitShared(page, 1);
    const out = (await page.evaluate(() => window.__shared))[0];
    assert(out.w * out.h <= MAX_PIXELS, `書き出しが上限超え ${out.w}×${out.h}`);
    assert(out.type === 'image/jpeg', `JPEG でない ${out.type}`);
    await closePage(page);
    return `書き出し ${out.w}×${out.h} = ${out.w * out.h} 画素、${out.name}`;
  });

  await check('2b. 縦向きの 48MP（8064×6048・Orientation=6）も、向きを直して上限の大きさで読む（原寸で読まずに縮めて読む。最終レビュー M6）', async () => {
    const page = await openApp('?nodetector=1');
    // 写真の読み込みの createImageBitmap が返した絵の大きさを記録する（原寸で読んでいないことを確かめる）
    await page.evaluate(() => {
      const orig = window.createImageBitmap.bind(window);
      window.__bitmaps = [];
      window.createImageBitmap = async (...a) => {
        const b = await orig(...a);
        if (a[0] instanceof Blob) window.__bitmaps.push(`${b.width}×${b.height}`);
        return b;
      };
    });
    await page.setInputFiles('#file-input', files.bigRot);
    await expectEditor(page, 120_000);
    await waitBlur(page);
    const size = await page.evaluate(() => window.__mosaic.photoSize());
    const bitmaps = await page.evaluate(() => window.__bitmaps);
    assert(bitmaps.length && bitmaps.every((b) => b === `${size.w}×${size.h}`), `原寸で読んだ: ${bitmaps}`);
    // 今までと同じ大きさ（向きを直した 6048×8064 を fitPixels で縮めたもの）
    const s = Math.sqrt(MAX_PIXELS / (6048 * 8064));
    assert(size.w === Math.floor(6048 * s) && size.h === Math.floor(8064 * s), `大きさ ${size.w}×${size.h}`);
    const red = ([r, g, b]) => r > 180 && g < 90 && b < 90;
    const top = await page.evaluate(() => window.__mosaic.previewPixel(0.5, 0.04));
    const bottom = await page.evaluate(() => window.__mosaic.previewPixel(0.5, 0.96));
    assert(red(top) && !red(bottom), `向きが違う（上 ${top}・下 ${bottom}）`);
    await closePage(page);
    return `${size.w}×${size.h}`;
  });

  await check('3. ?nodetector=1 で案内が出て、なぞって囲む（すぐぼかす）→ 保存できる', async () => {
    const page = await openApp('?nodetector=1');
    await page.setInputFiles('#file-input', files.plain);
    // はじめの写真で人がいない: 選ぶ画面を出さず、自動のモザイクの無い編集画面（1 本指は ▢）と「自分で囲んで」の案内（最終レビュー I2）
    await expectEditor(page);
    const text = await page.locator('#toast-text').textContent();
    assert(await page.locator('#toast').isVisible(), '案内が出ていない');
    assert(text === '人を見つけられませんでした。自分で囲んでください。', `案内の文言が違う: ${text}`);
    assert((await boxesOf(page)).length === 0, '自動のモザイクがある');
    assert((await page.evaluate(() => window.__mosaic.mode())) === 'draw', '1 本指の切り替えが ▢ でない');
    await page.screenshot({ path: join(outDir, 'smoke-3-nodetector.png') });
    await drawBox(page, 0.2, 0.3, 0.6, 0.7);
    const added = await regionsOf(page, 'added');
    assert(added === 1, `囲んだ範囲が増えていない (${added})`);
    // 注視の間は［保存］が無い（保存はふだんの画面からだけ。Task 10）
    assert(!(await page.locator('#ed-save').isVisible()), '注視の間に［保存］が出ている');
    await closeFocus(page);
    await page.click('#ed-save');
    await waitShared(page, 1);
    await page.waitForFunction(() => document.getElementById('toast-text').textContent === '写真を保存しました。', null, { timeout: 10_000 });
    await page.screenshot({ path: join(outDir, 'smoke-3-saved.png') });
    await closePage(page);
  });

  await check('4. 保存はすぐ保存する（ぼかさない人がいても顔の確認シートは無い）。保存の連打で 2 回保存しない', async () => {
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    assert((await keptCount(page)) === 1, '前提: ぼかさない人が 1 人いない');
    assert((await page.locator('#faces-sheet, #ed-faces, #faces').count()) === 0, '顔の確認シート・［顔を確認］が残っている');
    await page.click('#ed-save');
    await waitShared(page, 1);
    await page.waitForFunction(() => document.getElementById('toast-text').textContent === '写真を保存しました。', null, { timeout: 10_000 });
    // 指で［保存］を 3 回押しても、保存は 1 回だけ（前の保存から 1 秒あけてから）。
    // 1 回目の保存は共有シートを開いたまま（終わらない）にしておき、その間に 2・3 回目を押す。指のタップは前のタップを
    // 画面が受け取り終えるまで次を送れないので、書き出しが重いと 3 回のタップが 1 秒より長くかかり、保存し終えて 1 秒たった
    // 後の押し直し（2 回目の保存になってよい）になって失敗していた（2026-12-09 に 2 回続けて落ちた）。保存の途中の
    // 押し直しを確かめるため、時間には頼らない
    await page.waitForTimeout(1200);
    await page.evaluate(() => { window.__holdShare = new Promise((ok) => { window.__releaseShare = ok; }); });
    const sb = await page.locator('#ed-save').boundingBox();
    const cx = sb.x + sb.width / 2, cy = sb.y + sb.height / 2;
    await page.touchscreen.tap(cx, cy);
    await page.waitForFunction(() => window.__shareCalls >= 2, null, { timeout: 120_000, polling: 50 });
    // 書き出しを終えて［保存］が押せる状態に戻ってから押す（押せないボタンで止まったのではなく、保存の途中だから受け付けない）
    assert(!(await page.locator('#ed-save').isDisabled()), '前提: 共有シートを開いている間に［保存］が押せない');
    await page.waitForTimeout(1100);   // 1 回目から 1 秒より後（保存の途中なので、それでも受け付けない）
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(cx, cy);
    await page.waitForTimeout(500);
    const calls = await page.evaluate(() => window.__shareCalls);
    await page.evaluate(() => { window.__holdShare = null; window.__releaseShare(); });
    await waitShared(page, 2);
    await page.waitForTimeout(1500);
    const n = await page.evaluate(() => window.__shared.length);
    assert(calls === 2 && n === 2, `保存の途中の押し直しで ${calls - 1} 回・全部で ${n - 1} 回保存された`);
    await page.screenshot({ path: join(outDir, 'smoke-4-saved.png') });
    await closePage(page);
    return `連打 3 回で保存 ${n - 1} 回`;
  });

  // 写真の座標（割合）を画面の座標にしてタップする
  async function tapImage(page, fx, fy) {
    const pt = await page.evaluate(([x, y]) => {
      const s = window.__mosaic.photoSize();
      return window.__mosaic.imageToClient(s.w * x, s.h * y);
    }, [fx, fy]);
    await page.touchscreen.tap(pt.x, pt.y);
  }
  // fakepeople=team の 5 人（dev/fakescene.js。チームの色 A＋黒・チームの色 A（白の袖）・黒・別の色の服 1・別の色の服 2）の
  // 胴体の位置（写真に対する割合）
  const FAKE = ['teamDark', 'teamLight', 'black', 'other1', 'other2'];
  const tapFake = (page, who) => tapImage(page, [0.04, 0.23, 0.42, 0.61, 0.80][FAKE.indexOf(who)] + 0.07, 0.15 + 0.7 * 0.3);

  // 「モザイクをかけない人を選ぶ画面」（Task 11b）で明るい人の id と、写真の面に出ている画素
  const litIds = (page) => page.evaluate(() => window.__mosaic.litIds().sort((a, b) => a - b));
  const setupPixel = (page, fx, fy) => page.evaluate(([x, y]) => {
    const c = document.querySelector('#setup-stage canvas');
    const s = window.__mosaic.photoSize();
    const p = window.__mosaic.imageToClient(s.w * x, s.h * y);
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    return [...c.getContext('2d').getImageData(Math.round((p.x - r.left) * k), Math.round((p.y - r.top) * k), 1, 1).data];
  }, [fx, fy]);
  const keptIds = (page) => page.evaluate(() => window.__mosaic.state().regions.filter((r) => r.kind === 'person' && !r.hide).map((r) => r.id).sort((a, b) => a - b));
  const tapAndWait = async (page, who, n) => {
    await tapFake(page, who);
    await page.waitForFunction((k) => window.__mosaic.litIds().length === k, n, { timeout: 5000, polling: 50 });
  };

  await check('6. モザイクをかけない人を選ぶ画面: 文言・タップ前は写真だけ・1 人タップで同じユニフォームの人も明るく（ほかは暗く）・明るい人のタップで外す・［モザイクを確認］で直接編集画面（明るい人＝残す人）', async () => {
    // fakepeople=team: 合成画像に 5 人を描いて人として入れる（胴体の中央は左から 11%・30%・49%・68%・87%。id は 1〜5）
    const page = await openApp('?fakepeople=team');
    const start = await page.locator('#screen-start').innerText();
    assert(!start.includes('スマホの外'), 'はじめの画面に「写真はこのスマホの外に送られません」が残っている');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['setup']);
    // 文言（利用者確認済み）。色の見本・候補の画面・古い文言は無い
    const setupText = await page.locator('#screen-setup').innerText();
    assert((await text(page, '.setup-panel h1')).replace(/\s+/g, '') === 'モザイクをかけない人をタップしてください', `見出し: ${await text(page, '.setup-panel h1')}`);
    assert((await page.locator('.setup-panel h1 br').count()) === 1, '見出しが 2 行でない');
    const lead = (await page.locator('.setup-lead p').allInnerTexts()).map((t) => t.trim()).join('|');
    assert(lead === '同じユニフォームの人も明るくなります。|明るい人をもう一度タップすると、モザイクがかかります。', `説明: ${lead}`);
    assert((await text(page, '#setup-next')) === 'モザイクを確認', `ボタンの文言: ${await text(page, '#setup-next')}`);
    for (const s of ['選んだ色', '見つけました', 'ほかの人が混ざっていても', '候補', 'ふだん着', '子']) assert(!setupText.includes(s), `画面に「${s}」が残っている`);
    assert((await page.locator('#swatches, .swatch-btn, #screen-candidates, #setup-warning').count()) === 0, '色の見本・候補の画面・注意文の部品が残っている');
    const nb = await page.locator('#setup-next').boundingBox();
    assert(nb.height >= 44 && nb.y + nb.height <= page.viewportSize().height, `［モザイクを確認］が小さい・画面の外${Math.round(nb.height)}`);
    // タップ前: 写真だけ（明るい人なし・暗くしない・人数なし）
    const floor = [0.5, 0.05], lightTorso = [0.30, 0.36];
    assert((await litIds(page)).length === 0 && (await text(page, '#setup-status')).trim() === '', 'タップ前に明るい人・人数がある');
    const f0 = await setupPixel(page, ...floor), l0 = await setupPixel(page, ...lightTorso);
    await page.screenshot({ path: join(outDir, 'smoke-6-setup-before.png') });
    // 1 人タップ（チームの色 A＋黒の人の胴体）: 同じユニフォームのチームの色 A（白の袖）の人も明るい。ほかは注視と同じ暗さ
    await tapAndWait(page, 'teamDark', 2);
    assert(JSON.stringify(await litIds(page)) === '[1,2]', `明るい人: ${await litIds(page)}`);
    assert((await text(page, '#setup-status')).trim() === '2人', `人数: ${await text(page, '#setup-status')}`);
    const f1 = await setupPixel(page, ...floor), l1 = await setupPixel(page, ...lightTorso);
    assert(f1[0] < f0[0] * 0.7 && f1[1] < f0[1] * 0.7, `ほかの所が暗くならない ${f0} → ${f1}`);
    assert(Math.max(...[0, 1, 2].map((i) => Math.abs(l1[i] - l0[i]))) <= 2, `明るい人が暗い ${l0} → ${l1}`);
    await page.screenshot({ path: join(outDir, 'smoke-6-setup-tapped.png') });
    // 上の題（「チームの色」）は出さない。［＜］は残す（写真 1 枚なので「n / N」と［＞］は出さない。編集画面と同じ）
    assert(!(await page.locator('#screen-setup .topbar').innerText()).includes('チームの色') && (await page.locator('#setup-prev').isVisible()), '上の題が残っている・［＜］が無い');
    assert(!(await page.locator('#setup-count').isVisible()) && !(await page.locator('#setup-next-photo').isVisible()), '写真 1 枚で「n / N」・［＞］が出ている');
    // 色で明るくなった人をタップ → その人だけ外す（暗くなる。色は残る）。もう一度タップ → 戻る
    await tapAndWait(page, 'teamLight', 1);
    assert(JSON.stringify(await litIds(page)) === '[1]' && (await text(page, '#setup-status')).trim() === '1人', `外した後: ${await litIds(page)}`);
    const l2 = await setupPixel(page, ...lightTorso);
    const sum3 = (p) => p[0] + p[1] + p[2];
    assert(sum3(l2) < sum3(l0) * 0.7, `外した人が暗くならない ${l0} → ${l2}`);
    await page.screenshot({ path: join(outDir, 'smoke-6-setup-removed.png') });
    await tapAndWait(page, 'teamLight', 2);
    // 別の色の服 1 の人をタップ → 残す（色も足す）。もう一度タップ → 外れ、その人が足した色も外れる
    await tapAndWait(page, 'other1', 3);
    await tapAndWait(page, 'other1', 2);
    assert(JSON.stringify(await litIds(page)) === '[1,2]', `別の色の服の人を外した後: ${await litIds(page)}`);
    // 人のいない所のタップ: お知らせ（写真の下。出ている間は人数と入れ替わり、写真の面は動かない）
    const stage6 = await page.locator('#setup-stage').boundingBox();
    await tapImage(page, 0.5, 0.05);
    await page.locator('#setup-toast').waitFor({ state: 'visible', timeout: 5000 });
    assert((await text(page, '#setup-toast-text')) === 'モザイクをかけない人をタップしてください。', `お知らせ: ${await text(page, '#setup-toast-text')}`);
    assert((await page.locator('#setup-status').evaluate((e) => getComputedStyle(e).visibility)) === 'hidden', 'お知らせと人数が両方見えている');
    await noOverlap(page, '#setup-toast', '#setup-stage');
    await sameStage(page, '#setup-stage', stage6, 'お知らせで写真の面が動いた');
    assert(JSON.stringify(await litIds(page)) === '[1,2]', '人のいない所のタップで明るい人が変わった');
    // ［モザイクを確認］→ 直接編集画面。残す人＝明るい人。手がかりの色はその回だけ（決め方は mark）で、端末には保存しない
    const lit = await litIds(page);
    await page.click('#setup-next');
    await waitScreen(page, ['editor']);
    assert(JSON.stringify(await keptIds(page)) === JSON.stringify(lit), `編集画面の残す人 ${await keptIds(page)} と明るい人 ${lit} が違う`);
    const team6 = await page.evaluate(() => window.__mosaic.team());
    assert(team6 && team6.rule === 'mark' && team6.picks.length >= 1, `その回の色: ${JSON.stringify(team6)?.slice(0, 80)}`);
    assert((await page.evaluate(() => localStorage.getItem('photo-mosaic.team.v2'))) === null, '色を端末に保存した');
    await closePage(page);
    return `明るい人 ${lit}、その回の色 ${team6.picks.length}（rule=${team6.rule}）`;
  });

  await check('7. 編集画面: 写真のすぐ下の ✋｜▢・案内 2 行・足すボタン・下のボタン（取り消し・元の写真・保存）・枠を描かない・モザイクのタップでその注視（外側は暗く、同じ段が ◀ N / M ▶、消すボタン、閉じる・元の写真）', async () => {
    const page = await openApp('?fakepeople=team');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['setup']);
    await tapAndWait(page, 'teamDark', 2);   // 色は次回に引き継がないので、毎回タップから
    await continueSetup(page);
    assert((await keptCount(page)) === 2, `ぼかさない人 ${await keptCount(page)}`);
    // 案内 2 行（利用者確認済み）。ふだんと注視で 1 行目だけが変わる
    const HELP2 = 'モザイクをタップすると、位置やサイズを変更できます。|2本指で拡大・移動できます。';
    const HELP2F = '枠の中や角をなぞると、位置やサイズを変更できます。|2本指で拡大・移動できます。';
    const helpNow = async () => (await page.locator('#ed-help .help-row').allInnerTexts()).map((t) => t.trim()).join('|');
    assert((await helpNow()) === HELP2, `説明: ${await helpNow()}`);
    assert((await page.locator('#ed-help svg').count()) === 2, '案内にアイコンが無い');
    const editorText = await page.locator('#screen-editor').innerText();
    for (const s of ['ぼかさない人：', '顔を確認', 'プレビュー', '囲んでぼかす', '囲んでぼかさない', '消しゴム', '全員ぼかす', '遠くの人', '切り替わります', '指で囲んでください', '1本指で写真を動かせます', '重なっているモザイク']) {
      assert(!editorText.includes(s), `編集画面に「${s}」が残っている`);
    }
    assert((await page.locator('#ed-kept, #range-pop, #ed-preview, #ed-faces, #faces-sheet, [data-mode], #ed-focus-note').count()) === 0, '古い編集画面の部品が残っている');
    // 写真のすぐ下の 1 段（設計メモの「編集画面の並び」）: 横いっぱいの［✋｜▢］（アイコンだけ・読み上げの名前・44pt 以上）。
    // その下に案内 2 行、横いっぱいの［＋ モザイクを足す］、いちばん下に［取り消し］［元の写真］［保存］
    const st7 = await page.locator('#editor-stage').boundingBox();
    const vw = page.viewportSize().width;
    const m7 = await page.locator('#ed-mode').boundingBox();
    assert(m7.y >= st7.y + st7.height - 1 && m7.height >= 44, `切り替えの段が写真のすぐ下にない・低い (${Math.round(m7.y)} / ${Math.round(st7.y + st7.height)})`);
    assert(Math.abs(m7.x + m7.width / 2 - vw / 2) <= 1 && m7.width >= vw - 40, `切り替えの段が横いっぱいで画面の中心にない (${Math.round(m7.x)}, ${Math.round(m7.width)})`);
    const [mp, md] = await Promise.all(['#ed-mode-pan', '#ed-mode-draw'].map((s) => page.locator(s).boundingBox()));
    assert(mp.width >= 44 && mp.height >= 44 && md.width >= 44 && md.height >= 44, `切り替えが 44pt 未満 ${Math.round(mp.width)}×${Math.round(mp.height)}`);
    assert((await page.locator('#ed-mode-pan').getAttribute('aria-label')) === '写真を動かす' && (await page.locator('#ed-mode-draw').getAttribute('aria-label')) === '囲んでモザイクを足す', '切り替えの読み上げ');
    assert((await page.locator('#ed-mode-pan').innerText()).trim() === '' && (await page.locator('#ed-mode-draw').innerText()).trim() === '', '切り替えに文字がある（アイコンだけ）');
    const hb7 = await page.locator('#ed-help').boundingBox();
    assert(m7.y + m7.height <= hb7.y + 1, '案内が切り替えの下にない');
    // 1 本指の切り替え（Task 12）: どの道でも最初は ▢。選んだ方は強調色（背景）。切り替えても案内も写真の面も変わらない
    const pressed = async () => [await page.locator('#ed-mode-pan').getAttribute('aria-pressed'), await page.locator('#ed-mode-draw').getAttribute('aria-pressed')].join(',');
    assert((await page.evaluate(() => window.__mosaic.mode())) === 'draw' && (await pressed()) === 'false,true', `自動の道の最初が ▢ でない (${await pressed()})`);
    const accent = 'rgb(143, 168, 255)';
    const bgOf = (s) => page.locator(s).evaluate((el) => getComputedStyle(el).backgroundColor);
    assert((await bgOf('#ed-mode-draw')) === accent && (await bgOf('#ed-mode-pan')) !== accent, '選んだ方が強調色でない');
    await setMode(page, 'pan');
    await page.waitForFunction(([s, c]) => getComputedStyle(document.querySelector(s)).backgroundColor === c, ['#ed-mode-pan', accent], { timeout: 3000, polling: 50 }).catch(() => {});
    assert((await pressed()) === 'true,false' && (await bgOf('#ed-mode-pan')) === accent, '✋ を押しても切り替わらない');
    assert((await helpNow()) === HELP2, `✋ で案内が変わった: ${await helpNow()}`);
    await sameStage(page, '#editor-stage', st7, '切り替えで写真の面が動いた');
    await setMode(page, 'draw');
    // 背景色は短い遷移で変わるので、強調色になるのを待ってから見る
    await page.waitForFunction(([s, c]) => getComputedStyle(document.querySelector(s)).backgroundColor === c, ['#ed-mode-draw', accent], { timeout: 3000, polling: 50 }).catch(() => {});
    assert((await pressed()) === 'false,true' && (await bgOf('#ed-mode-draw')) === accent, `▢ に戻しても切り替わらない (${await pressed()} ${await bgOf('#ed-mode-draw')})`);
    // いちばん下: ふだん［↶ 取り消し］［元の写真（真ん中の枠いっぱい）］［保存（強調色）］。左右は同じ幅で 44px 以上
    const labels = (await footVisible(page)).map((b) => b.label);
    assert(labels.join(',') === '取り消し,元の写真,保存', `下のボタン: ${labels}`);
    const boxes = (await footVisible(page)).map((b) => b.box);
    assert(Math.abs(boxes[0].width - boxes[2].width) <= 1, `左右の幅がそろっていない ${boxes.map((b) => Math.round(b.width))}`);
    assert(boxes.every((b) => Math.abs(b.y - boxes[0].y) < 1), '1 段になっていない');
    assert(boxes.every((b) => b.height >= 44 && b.width >= 44), '44px より小さいボタンがある');
    assert((await bgOf('#ed-save')) === accent, '［保存］が強調色でない');
    assert((await page.locator('#ed-undo svg').count()) === 1, '［取り消し］に ↶ が無い');
    const footNormal = await footSlots(page);
    const vh = page.viewportSize().height;
    assert(boxes[2].y + boxes[2].height <= vh, `保存ボタンが画面の外 (${Math.round(boxes[2].y + boxes[2].height)} > ${vh})`);
    // 写真は仕上がりのまま: 人の枠を 1 本も描かない
    await waitBlur(page);
    await page.waitForTimeout(200);
    const marks0 = await frameMarks(page);
    assert(marks0 < 30, `選んでいないのに枠の色の画素が ${marks0}`);
    await noPhotoX(page);
    assert(!(await page.locator('#ed-remove').isVisible()), '選んでいないのに［モザイクを消す］が出ている');
    assert((await page.locator('#ed-focus').evaluate((el) => getComputedStyle(el).visibility)) === 'hidden', 'ふだんに注視の段が出ている');
    // ［＋ モザイクを足す］: 案内の下、下のボタンの上に横いっぱい（44pt 以上）
    const ab = await page.locator('#ed-add').boundingBox();
    assert(await page.locator('#ed-add').isVisible() && ab.height >= 44, `［＋ モザイクを足す］が出ていない・低い ${ab?.height}`);
    assert((await text(page, '#ed-add')).trim() === 'モザイクを足す' && (await page.locator('#ed-add svg').count()) === 1, `足すボタンの文言: ${await text(page, '#ed-add')}`);
    assert(ab.y >= hb7.y + hb7.height - 1 && ab.y + ab.height <= boxes[0].y + 1, '足すボタンが案内の下・下のボタンの上にない');
    await noOverlap(page, '#ed-add', '#editor-stage');
    // 人のいない所（人と人の間の高さの真ん中。注視に入ると選んだ人が狭いので拡大する（2026-12-09）。その後も画面の中にある所）
    const empty = [0.585, 0.5];
    const px0 = await shownPixel(page, ...empty);
    await page.screenshot({ path: join(outDir, 'smoke-7-editor.png') });
    // ぼかしの無い人（チームの色 A＋黒）のタップは何も選ばない・何も変えない
    const before = JSON.stringify(await page.evaluate(() => window.__mosaic.state().regions.map((r) => r.hide)));
    await tapFake(page, 'teamDark');
    await page.waitForTimeout(150);
    assert((await selected(page)) === null, 'ぼかしの無い人のタップで何かを選んだ');
    // ぼかしている人（別の色の服 1）のタップ: その人の四角だけを選ぶ（人の状態は変わらない。お知らせも出ない）
    await tapFake(page, 'other1');
    await page.waitForFunction(() => window.__mosaic.selectedArea() !== null, null, { timeout: 5000 });
    assert(JSON.stringify(await page.evaluate(() => window.__mosaic.state().regions.map((r) => r.hide))) === before, 'タップで人の状態が変わった');
    assert(!(await page.locator('#toast').isVisible()), 'タップでお知らせが出た');
    await page.waitForTimeout(150);
    // 選んだ人の外枠は写真の面の幅の 1/4 より狭いので、約 1/4 になるまで拡大してその真ん中へ（2026-12-09）
    const zf = await page.evaluate(() => {
      const b = window.__mosaic.boxes().find((q) => q.id === window.__mosaic.selectedArea());
      const a = window.__mosaic.imageToClient(b.rect.x, b.rect.y), c = window.__mosaic.imageToClient(b.rect.x + b.rect.w, b.rect.y + b.rect.h);
      const r = document.querySelector('#editor-stage canvas').getBoundingClientRect();
      return { w: (c.x - a.x) / r.width, zoom: window.__mosaic.zoom() };
    });
    assert(zf.zoom > 1.05 && Math.abs(zf.w - 0.25) < 0.01, `注視に入っても狭いモザイクを拡大しない（幅 ${zf.w.toFixed(3)}・倍率 ${zf.zoom.toFixed(2)}）`);
    const marks1 = await frameMarks(page);
    assert(marks1 > 300, `選んだ四角の枠が描かれていない (${marks1})`);
    await noPhotoX(page);
    // 注視: 写真のすぐ下の段は［◀］「モザイク N / M」［▶］（切り替えと同じ場所・横いっぱい）。案内は 1 行目だけ変わる。
    // ［モザイクを消す］は足すボタンと同じ場所・形。いちばん下は［閉じる］［元の写真］
    const f7 = await page.locator('#ed-focus').boundingBox();
    assert(Math.abs(f7.y - m7.y) < 1 && Math.abs(f7.width - m7.width) < 1, '注視の段が切り替えと同じ場所・幅でない');
    assert((await page.locator('#ed-mode').evaluate((el) => getComputedStyle(el).visibility)) === 'hidden', '注視の間も切り替えが見えている');
    assert((await helpNow()) === HELP2F && (await page.locator('#ed-help').isVisible()), `注視の案内: ${await helpNow()}`);
    const hf7 = await page.locator('#ed-help').boundingBox();
    assert(Math.abs(hf7.y - hb7.y) < 1, '注視の案内がふだんと同じ場所にない');
    const rb = await page.locator('#ed-remove').boundingBox();
    assert(await page.locator('#ed-remove').isVisible() && rb.height >= 44, `［モザイクを消す］が出ていない・低い ${rb?.height}`);
    assert((await text(page, '#ed-remove')).trim() === 'モザイクを消す', `ボタンの文言: ${await text(page, '#ed-remove')}`);
    assert(Math.abs(rb.y - ab.y) < 1 && Math.abs(rb.height - ab.height) < 1, '［モザイクを消す］が足すボタンと同じ場所・形でない');
    assert(!(await page.locator('#ed-add').isVisible()), '注視の間も足すボタンが見えている');
    const nBoxes = (await boxesOf(page)).length;
    const cnt7 = (await text(page, '#ed-box-count')).trim();
    assert(new RegExp(`^モザイク \\d+ / ${nBoxes}$`).test(cnt7), `数: ${cnt7}（モザイク ${nBoxes} 個）`);
    for (const sel of ['#ed-box-prev', '#ed-box-next']) {
      const b = await page.locator(sel).boundingBox();
      assert(b.width >= 44 && b.height >= 44, `${sel} が 44pt 未満`);
    }
    assert((await page.locator('#ed-box-prev').getAttribute('aria-label')) === '前のモザイク' && (await page.locator('#ed-box-next').getAttribute('aria-label')) === '次のモザイク', '◀▶ の読み上げ');
    // いちばん下: 注視［↶ 取り消し］［仕上がり｜元の写真（同じ枠を 2 つに分ける）］［閉じる］。左右のボタンと真ん中の枠は
    // ふだんと同じ位置・大きさ（Task 11b）
    const fv = await footVisible(page);
    assert(fv.map((b) => b.label).join(',') === '取り消し,仕上がり,元の写真,閉じる', `注視の下のボタン: ${fv.map((b) => b.label)}`);
    for (const b of fv) assert(b.box.width >= 44 && b.box.height >= 44, `注視の下のボタン ${b.label} が 44pt 未満 ${Math.round(b.box.width)}×${Math.round(b.box.height)}`);
    assert((await footSlots(page)) === footNormal, `いちばん下の列の位置・大きさがふだんと違う ${footNormal} → ${await footSlots(page)}`);
    assert(Math.abs(fv[3].box.x - boxes[2].x) < 1 && Math.abs(fv[3].box.width - boxes[2].width) < 1, '［閉じる］が［保存］と同じ場所・大きさでない');
    assert(Math.abs(fv[1].box.x - boxes[1].x) < 1 && Math.abs(fv[2].box.x + fv[2].box.width - (boxes[1].x + boxes[1].width)) < 1, '［仕上がり｜元の写真］が［元の写真］の枠を 2 つに分けていない');
    assert(!(await page.locator('#ed-undo').isDisabled()), '注視で［取り消し］を押せない');
    await noOverlap(page, '#ed-remove', '#editor-stage');
    await noOverlap(page, '#ed-remove', '.foot');
    await noOverlap(page, '#ed-focus', '#editor-stage');
    await noOverlap(page, '#ed-focus', '#ed-help');
    await sameStage(page, '#editor-stage', st7, '注視に入ると写真の面が動いた');
    // 選んだモザイクの外側は少し暗い（rgba(11,14,19,0.5)）
    const px1 = await shownPixel(page, ...empty);
    assert(px1[0] < px0[0] * 0.7 && px1[1] < px0[1] * 0.7, `注視の外側が暗くならない ${px0} → ${px1}`);
    const c7 = await ctrlOf(page);
    assert(c7 && c7.corners.length === 4, '四隅の印が 4 つでない');
    for (const k of [...c7.corners, ...c7.edges]) assert(k.hit.x1 - k.hit.x0 >= 44 && k.hit.y1 - k.hit.y0 >= 44, `${k.name} の押せる範囲が 44pt 未満`);
    await page.screenshot({ path: join(outDir, 'smoke-7-selected.png') });
    // ［閉じる］でふだんに戻る（暗さも戻る）
    await closeFocus(page);
    await page.waitForTimeout(150);
    assert(await page.locator('#ed-help').isVisible() && (await page.locator('#ed-save').isVisible()), '閉じてもふだんに戻らない');
    const px2 = await shownPixel(page, ...empty);
    assert(Math.abs(px2[0] - px0[0]) <= 3, `閉じても暗いまま ${px0} → ${px2}`);
    const body = await page.locator('body').innerText();
    assert(!body.includes('残す'), '画面に「残す」が残っている');
    assert(!body.includes('子'), '画面の文言に「子」が残っている');
    await closePage(page);
    return `枠の色の画素 選ぶ前 ${marks0}・選んだ後 ${marks1}`;
  });

  await check('11. 注視: 囲む → すぐぼかして注視 → 閉じる・タップで注視・◀▶ → 移動・大きさ → 消す → 次の注視。自動の四角の消すと移動。足すボタン', async () => {
    // fakepeople=1: 左の人（x 15〜35%）はぼかさない、右の人（x 60〜80%）はぼかす（四角の id 2）。縦は 15〜85%
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    let nativeDialog = false;
    page.on('dialog', (d) => { nativeDialog = true; d.dismiss(); });
    // なぞって囲む → すぐぼかして、足した四角を選んだ状態（四隅の丸・右上の ×）。［ぼかす］［ぼかさない］は出ない。
    // 写真の面の大きさは変わらない
    const stage0 = await page.locator('#editor-stage').boundingBox();
    const id = await drawBox(page, 0.74, 0.2, 0.97, 0.45);   // 右の人の四角に少し重なる
    assert((await regionsOf(page, 'added')) === 1, '囲んでも範囲ができない');
    await sameStage(page, '#editor-stage', stage0, '囲んだ直後に写真の面が動いた');
    assert((await page.locator('#range-pop, .range-btn').count()) === 0, '［ぼかす］［ぼかさない］のボタンが残っている');
    assert(!(await page.locator('#ed-save').isDisabled()), '囲んだ直後に保存を押せない');
    await noPhotoX(page);
    // 四隅の L 字の印は四角の角にぴったり（fix round 1 I-2・fix round 2）。押せる範囲は 44pt
    const corners = await page.evaluate(([x0, y0, x1, y1]) => {
      const s = window.__mosaic.photoSize();
      const p = (x, y) => window.__mosaic.imageToClient(s.w * x, s.h * y);
      return { nw: p(x0, y0), ne: p(x1, y0), se: p(x1, y1), sw: p(x0, y1) };
    }, [0.74, 0.2, 0.97, 0.45]);
    const c11 = await ctrlOf(page);
    for (const k of c11.corners) {
      assert(Math.hypot(k.x - corners[k.name].x, k.y - corners[k.name].y) <= 1.5, `${k.name} の印が角から離れている (${Math.round(k.x)},${Math.round(k.y)})`);
      assert(k.hit.x1 - k.hit.x0 >= 44 && k.hit.y1 - k.hit.y0 >= 44, `${k.name} の押せる範囲が 44pt 未満`);
    }
    await page.screenshot({ path: join(outDir, 'smoke-11-area-selected.png') });
    // 注視の間の、印の押せる範囲（四角の外。下に右の人の四角がある）と選んだ四角の中のタップは何もしない
    await page.touchscreen.tap(corners.sw.x - 18, corners.sw.y + 18);
    assert((await selected(page)) === id, `注視の間のタップで別の四角を選んだ (${await selected(page)})`);
    await tapImage(page, 0.9, 0.3);
    assert((await selected(page)) === id, '注視の間の選んだ四角の中のタップで注視が変わった');
    const kept0 = await keptCount(page);
    // 選んだ四角の外のタップはふだんに戻る（2026-12-09）。何もない所でも、見えていないほかのモザイク（右の人）の上でも、
    // そのモザイクには移らない
    await tapImage(page, 0.5, 0.05);
    assert((await selected(page)) === null, '注視の間の何もない所のタップでふだんに戻らない');
    await tapImage(page, 0.905, 0.25);
    assert((await selected(page)) === id, '足した四角をタップで選び直せない');
    await tapImage(page, 0.65, 0.7);
    assert((await selected(page)) === null, `注視の間のほかのモザイクの上のタップでふだんに戻らない (${await selected(page)})`);
    await tapImage(page, 0.905, 0.25);
    assert((await selected(page)) === id, '足した四角をタップで選び直せない（2 回目）');
    // 印から始めて 12px 未満しか動かさないなぞりもタップ（大きさを変えない。fix round 2）
    const rTap = (await areas(page))[0].rect;
    await touchDrag(page, { x: corners.sw.x - 6, y: corners.sw.y + 6 }, { x: corners.sw.x - 15, y: corners.sw.y + 12 });
    assert(JSON.stringify((await areas(page))[0].rect) === JSON.stringify(rTap), '印からの小さいなぞりで大きさが変わった');
    assert((await selected(page)) === id, '印からの小さいなぞりで注視が変わった');
    // ［閉じる］でふだん。印・［モザイクを消す］が消え、3 行の案内に戻る
    await closeFocus(page);
    assert((await ctrlOf(page)) === null && !(await page.locator('#ed-remove').isVisible()), '閉じても印か［モザイクを消す］が残る');
    assert(await page.locator('#ed-help').isVisible(), '閉じても 3 行の案内に戻らない');
    assert((await keptCount(page)) === kept0, '閉じると人が変わった');
    // ふだんの何もない所のタップは何もしない
    await tapImage(page, 0.5, 0.05);
    assert((await selected(page)) === null, 'ふだんの何もない所のタップで何かを選んだ');
    // 足した四角だけの所をタップすると注視
    await tapImage(page, 0.905, 0.25);
    assert((await selected(page)) === id, '足した四角のタップで注視に入らない');
    // 右の人の四角と足した四角が重なる所: いちばん小さい（足した四角）の注視
    await closeFocus(page);
    await tapImage(page, 0.77, 0.3);
    assert((await selected(page)) === id, '重なった所でいちばん小さい四角を選ばない');
    // ◀▶: 面積の大きい順（右の人 → 足した四角）。端は反対の端へ回る。数は「モザイク N / M」
    const order = await page.evaluate(() => window.__mosaic.boxes().slice().sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h || a.id - b.id).map((b) => b.id));
    const M = order.length;
    assert((await text(page, '#ed-box-count')).trim() === `モザイク ${order.indexOf(id) + 1} / ${M}`, `数: ${await text(page, '#ed-box-count')}`);
    await page.click('#ed-box-next');
    const nextId = order[(order.indexOf(id) + 1) % M];
    assert((await selected(page)) === nextId, `▶ で次に大きいモザイクに移らない (${await selected(page)} ≠ ${nextId})`);
    assert((await text(page, '#ed-box-count')).trim() === `モザイク ${order.indexOf(nextId) + 1} / ${M}`, `▶ の後の数: ${await text(page, '#ed-box-count')}`);
    await page.screenshot({ path: join(outDir, 'smoke-11-step.png') });
    await page.click('#ed-box-prev');
    assert((await selected(page)) === id, '◀ で戻らない');
    // 中をなぞると移動。閉じて取り消しで戻る
    const r0 = (await areas(page))[0].rect;
    const a = await imagePoint(page, 0.9, 0.33);
    await touchDrag(page, a, { x: a.x - 60, y: a.y + 40 });
    const r1 = (await areas(page))[0].rect;
    assert(r1.x < r0.x - 10 && r1.y > r0.y + 10 && Math.abs(r1.w - r0.w) < 1e-6 && Math.abs(r1.h - r0.h) < 1e-6, `移動しない ${JSON.stringify(r0)} → ${JSON.stringify(r1)}`);
    assert((await selected(page)) === id, '動かした後に注視のままでない');
    // 注視でも［取り消し］で戻る（Task 11b）。注視のまま
    assert(await page.locator('#ed-undo').isVisible(), '注視の間に［取り消し］が無い');
    assert((await undoOnce(page)) === id, '注視の取り消しの後に注視が外れた');
    assert(JSON.stringify((await areas(page))[0].rect) === JSON.stringify(r0), '移動が取り消しで戻らない');
    // 四隅の印（左下）をなぞると大きさ。閉じて取り消しで戻る
    await tapImage(page, 0.905, 0.25);
    await page.waitForTimeout(100);
    const sw = (await ctrlOf(page)).corners.find((k) => k.name === 'sw');
    await touchDrag(page, sw, { x: sw.x - 50, y: sw.y + 50 });
    const r2 = (await areas(page))[0].rect;
    assert(r2.w > r0.w + 10 && r2.h > r0.h + 10 && Math.abs(r2.x + r2.w - (r0.x + r0.w)) < 1e-6 && Math.abs(r2.y - r0.y) < 1e-6, `大きさが変わらない ${JSON.stringify(r2)}`);
    await page.screenshot({ path: join(outDir, 'smoke-11-area-resized.png') });
    assert((await undoOnce(page)) === id, '大きさの取り消しの後に注視が外れた');
    assert(JSON.stringify((await areas(page))[0].rect) === JSON.stringify(r0), '大きさの変更が取り消しで戻らない');
    await tapImage(page, 0.905, 0.25);
    assert((await selected(page)) === id, '足した四角をもう一度選べない');
    // ［モザイクを消す］→ アプリ内の確認（window.confirm は使わない）→ やめる → 残る
    await page.click('#ed-remove');
    // 開いた直後の［消す］は受け付けない（連打で消さない）
    await page.evaluate(() => document.getElementById('area-dialog-ok').click());
    assert((await regionsOf(page, 'added')) === 1, '開いた直後の［消す］で消えた');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    assert((await text(page, '#area-dialog-text')) === 'このモザイクを消しますか？', `確認の文言: ${await text(page, '#area-dialog-text')}`);
    const dbtn = (await page.locator('#area-dialog button').allInnerTexts()).map((t) => t.trim());
    assert(dbtn.join(',') === 'やめる,消す', `確認のボタン: ${dbtn}`);
    // 確認の間も、どの四角を消すのかが見える: 写真は暗くしすぎず（不透明度 0.5 以下）、確認は写真の下に出て、
    // 選んだ枠は出たまま（M-5・fix round 2）。警告の色は確認の［消す］だけ
    const bgAlpha = await page.evaluate(() => {
      const m = getComputedStyle(document.getElementById('area-dialog')).backgroundColor.match(/[\d.]+/g);
      return m.length > 3 ? Number(m[3]) : 1;
    });
    assert(bgAlpha <= 0.5, `確認の後ろが暗すぎる (${bgAlpha})`);
    await noOverlap(page, '#area-dialog .dialog', '#editor-stage');
    assert((await frameMarks(page)) > 300 && (await ctrlOf(page)) !== null, '確認の間に選んだ枠が消えた');
    assert((await selected(page)) === id, '確認の間に選んでいる四角が変わった');
    const okBg = await page.locator('#area-dialog-ok').evaluate((el) => getComputedStyle(el).backgroundColor);
    const rmBg = await page.locator('#ed-remove').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert(okBg === 'rgb(255, 138, 101)' && rmBg !== okBg, `警告の色: 確認の消す ${okBg}・モザイクを消す ${rmBg}`);
    await page.screenshot({ path: join(outDir, 'smoke-11-area-confirm.png') });
    await page.click('#area-dialog-cancel');
    assert((await regionsOf(page, 'added')) === 1, 'やめるで範囲が消えた');
    // ［モザイクを消す］→ 消す → 消える。残ったモザイク（右の人）の注視に移る（消した所に重なっていれば知らせる）
    await removeSelected(page);
    assert((await regionsOf(page, 'added')) === 0, '消すで範囲が消えない');
    assert((await selected(page)) === 2, `消した後に残ったモザイクの注視に移らない (${await selected(page)})`);
    assert(!(await page.locator('#screen-editor').innerText()).includes('重なっているモザイク'), '消した後に重なりの知らせが出た');
    // 注視の取り消しで、消したモザイクが戻り、その注視に戻る
    assert((await undoOnce(page)) === id, '消した後の取り消しで、戻ったモザイクの注視にならない');
    assert((await regionsOf(page, 'added')) === 1, '取り消しで範囲が戻らない');
    // 自動の四角（右の人）の消す: その人をぼかさないにする（触った）。次のモザイク（足した四角）の注視に移る。取り消し 1 回で戻る
    await tapImage(page, 0.65, 0.7);
    assert((await selected(page)) === 2, `右の人の四角を選べない (${await selected(page)})`);
    await removeSelected(page);
    let right = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2));
    assert(!right.hide && right.touched, `消すで右の人がぼかさないにならない ${JSON.stringify(right)}`);
    assert(!(await boxesOf(page)).some((b) => b.id === 2), '消した後も右の人の四角がある');
    assert((await selected(page)) === id, `消した後に次のモザイクの注視に移らない (${await selected(page)})`);
    await undoOnce(page);
    right = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2));
    assert(right.hide && !right.touched, '消すが取り消しで戻らない');
    // 自動の四角を動かす: その人はぼかさない（消した印 removed）にして、動かした所に自動のモザイク（moved。くり抜きを作り直す
    // 側。Task 12）。注視のまま。取り消し 1 回で戻る
    await tapImage(page, 0.65, 0.7);
    assert((await selected(page)) === 2, '右の人の四角を選べない（2 回目）');
    const next = await page.evaluate(() => window.__mosaic.state().nextId);
    const m = await imagePoint(page, 0.65, 0.7);
    await touchDrag(page, m, { x: m.x - 40, y: m.y });
    right = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2));
    const moved = await page.evaluate((k) => window.__mosaic.state().regions.find((r) => r.id === k), next);
    assert(!right.hide && right.removed && moved && moved.kind === 'moved', `自動の四角の移動: 人 ${JSON.stringify(right)}・範囲 ${JSON.stringify(moved)}`);
    assert((await selected(page)) === next, '動かした範囲の注視のままでない');
    // 取り消すと動かした範囲は無くなり、元の自動のモザイク（id 2）の注視に戻る
    assert((await undoOnce(page)) === 2, '自動の四角の移動の取り消しで、元のモザイクの注視に戻らない');
    right = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2));
    assert(right.hide && !(await page.evaluate((k) => window.__mosaic.state().regions.some((r) => r.id === k), next)), '自動の四角の移動が取り消し 1 回で戻らない');
    // 自動の四角の右の辺の印で広げて離した直後の描画から、広げた所までぼけている（2026-12-09。後から追いつく間に、新しい
    // 枠の中へ前の形のぼけた絵を重ねていた。iPhone で、離した後に枠とぼけた所がずれて見えた）。もう 1 回広げても同じ
    await tapImage(page, 0.65, 0.7);
    assert((await selected(page)) === 2, '右の人の四角を選べない（3 回目）');
    for (let n = 0; n < 2; n++) {
      const sid = await selected(page);
      const old = (await boxesOf(page)).find((b) => b.id === sid).rect;
      const eh = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
      const pk = await peekAfterRelease(page, eh, { x: eh.x + 40, y: eh.y }, old);
      assert(pk.ready && pk.grown > 10 && pk.checked > 0 && pk.plain === 0, `広げて離した直後の注視で、枠とぼけた所がずれている（${n + 1} 回目） ${JSON.stringify(pk)}`);
    }
    await page.screenshot({ path: join(outDir, 'smoke-11-auto-resized.png') });
    await undoOnce(page);
    await undoOnce(page);
    right = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2));
    assert(right.hide && !right.removed, '自動の四角の大きさの変更が取り消し 2 回で戻らない');
    // 注視の間に、選んだ四角の印の押せる範囲の外から始めたなぞりは、新しく囲まない（写真を動かす。ほかのモザイクは外して見せているため）
    await tapImage(page, 0.905, 0.25);
    const nw = (await ctrlOf(page)).corners.find((k) => k.name === 'nw');
    const nAdded = await regionsOf(page, 'added');
    const rKeep = (await areas(page))[0].rect;
    await touchDrag(page, { x: nw.x + 5, y: nw.y - 40 }, { x: nw.x - 115, y: nw.y + 80 });
    assert((await regionsOf(page, 'added')) === nAdded, '注視の間の四角の外からのなぞりで囲んだ');
    assert(JSON.stringify((await areas(page))[0].rect) === JSON.stringify(rKeep), '四角の外から始めたなぞりで大きさが変わった');
    assert((await selected(page)) === id, '四角の外からのなぞりで注視が変わった');
    assert(!(await page.locator('#area-dialog').isVisible()), 'なぞりで確認が出た');
    // ふだんでは、そのなぞりは新しく囲み、足した四角の注視に入る
    await closeFocus(page);
    const nid = await drawBox(page, 0.4, 0.05, 0.55, 0.3);
    assert((await regionsOf(page, 'added')) === nAdded + 1 && (await selected(page)) === nid, 'ふだんのなぞりで囲んで注視に入らない');
    await undoOnce(page);
    // 小さいなぞり（24px 未満）はタップ: 右の人の四角の注視（何も足さない）
    const p0 = await imagePoint(page, 0.7, 0.6);
    await touchDrag(page, p0, { x: p0.x + 12, y: p0.y + 6 });
    assert((await selected(page)) === 2, '小さいなぞりがタップにならない');
    assert((await regionsOf(page, 'added')) === nAdded, '小さいなぞりで範囲ができた');
    await closeFocus(page);
    // ［＋ モザイクを足す］: 見えている範囲の中央に、見えている幅の 1/5・縦横比 1:2.4。そのまま注視、取り消し 1 回で戻る。
    // 注視に入ったときの自動の拡大（2026-12-09）で拡大していることがあるので、見えている範囲は写真の面と表示の倍率から求める
    const addId = await page.evaluate(() => window.__mosaic.state().nextId);
    const vis = await page.evaluate(() => {
      const s = window.__mosaic.photoSize();
      const o = window.__mosaic.imageToClient(0, 0), e = window.__mosaic.imageToClient(s.w, s.h);
      const k = (e.x - o.x) / s.w;
      const r = document.querySelector('#editor-stage canvas').getBoundingClientRect();
      const x0 = Math.max(0, (r.left - o.x) / k), y0 = Math.max(0, (r.top - o.y) / k);
      const x1 = Math.min(s.w, (r.right - o.x) / k), y1 = Math.min(s.h, (r.bottom - o.y) / k);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    });
    await page.click('#ed-add');
    await page.waitForFunction((k) => window.__mosaic.selectedArea() === k, addId, { timeout: 5000, polling: 50 });
    const ar = (await areas(page)).find((r) => r.id === addId).rect;
    const expW = Math.min(vis.w / 5, vis.h / 2.4);
    assert(Math.abs(ar.w - expW) < 1 && Math.abs(ar.h - expW * 2.4) < 1, `足した大きさ ${ar.w}×${ar.h}（見えている範囲 ${JSON.stringify(vis)}）`);
    assert(Math.abs(ar.x + ar.w / 2 - (vis.x + vis.w / 2)) < 1 && Math.abs(ar.y + ar.h / 2 - (vis.y + vis.h / 2)) < 1, `足した位置が中央でない ${JSON.stringify(ar)}`);
    await page.screenshot({ path: join(outDir, 'smoke-11-added.png') });
    await undoOnce(page);
    assert(!(await areas(page)).some((r) => r.id === addId), '足したモザイクが取り消し 1 回で戻らない');
    // 縦に長い四角: 左右の辺の中央の印だけが出て（上下の辺は 88px 未満）、右の辺の印をなぞると幅だけが変わる（fix round 2）
    const tall = await drawBox(page, 0.03, 0.08, 0.11, 0.95);
    const ct = await ctrlOf(page);
    assert(ct.edges.map((k) => k.name).join(',') === 'e,w', `縦に長い四角の辺の印: ${ct.edges.map((k) => k.name)}`);
    for (const k of ct.edges) assert(k.hit.x1 - k.hit.x0 >= 44 && k.hit.y1 - k.hit.y0 >= 44, `${k.name} の押せる範囲が 44pt 未満`);
    await page.screenshot({ path: join(outDir, 'smoke-11-tall-edges.png') });
    const t0 = (await areas(page)).find((r) => r.id === tall).rect;
    const eMark = ct.edges.find((k) => k.name === 'e');
    await touchDrag(page, eMark, { x: eMark.x + 40, y: eMark.y + 30 });
    const t1 = (await areas(page)).find((r) => r.id === tall).rect;
    assert(t1.w > t0.w + 10 && Math.abs(t1.h - t0.h) < 1e-6 && Math.abs(t1.y - t0.y) < 1e-6 && Math.abs(t1.x - t0.x) < 1e-6, `右の辺の印で幅だけが変わらない ${JSON.stringify(t0)} → ${JSON.stringify(t1)}`);
    await undoOnce(page);
    assert(!nativeDialog, 'window.confirm などのブラウザのダイアログが出た');
    await closePage(page);
  });

  await check('11c. 注視で拡大して少しだけ動かす・大きさを変えると、そのまま決まり、離した直後からぼけた所も新しい外枠に合う（2026-12-09）', async () => {
    // 利用者の iPhone で、拡大して少しの微調整だとぼかしが更新されなかった（指の動きが 12px 未満だと、離したときにタップとして
    // 捨てていた。白い枠は動いて見えてから戻った）。拡大中は短い距離（js/areas.js の editSlop）からドラッグになり、離した所で決まる。
    // 印に触れて 2px だけずれたのはタップのまま（大きさを変えない）。自動のモザイク（右の人。id 2）と囲んだ範囲の両方で
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    await waitBlur(page);
    const rectOf = (id) => page.evaluate((k) => window.__mosaic.boxes().find((b) => b.id === k)?.rect ?? null, id);
    const centerOfRect = (r) => page.evaluate((q) => window.__mosaic.imageToClient(q.x + q.w / 2, q.y + q.h / 2), r);
    async function zoomOn(r, want) {
      for (let i = 0; i < 60 && (await page.evaluate(() => window.__mosaic.zoom())) < want; i++) {
        const c = await centerOfRect(r);
        await page.mouse.move(c.x, c.y);
        await page.mouse.wheel(0, -80);
        await page.waitForTimeout(20);
      }
      return page.evaluate(() => window.__mosaic.zoom());
    }
    const notes = [];
    async function fine(label) {
      let sid = await selected(page);
      // 3 倍（右の人の四角の右の辺の印が写真の面に入る倍率。editSlop は 4px）
      const z = await zoomOn(await rectOf(sid), 3);
      assert(z >= 3, `${label}: 拡大できない (${z})`);
      await waitBlur(page);
      // 印に触れて 2px だけずれた: タップのまま
      const r0 = await rectOf(sid);
      const e0 = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
      await touchDrag(page, e0, { x: e0.x + 2, y: e0.y });
      assert((await selected(page)) === sid && JSON.stringify(await rectOf(sid)) === JSON.stringify(r0), `${label}: 印からの 2px のずれで大きさが変わった`);
      // 右の辺の印を 6px: 幅だけ広がり、離した直後の描画で絵が追いついている（白い枠の中に元の写真が出ない）。
      // 広げた所は細いので、元の右の辺の 10px 内側から、新しい右の辺の 6px 内側（白い線とその影の外）までを見る
      const e1 = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
      const pk = await peekAfterRelease(page, e1, { x: e1.x + 6, y: e1.y }, { ...r0, w: r0.w - 12 }, 6);
      sid = await selected(page);
      const r1 = await rectOf(sid);
      assert(r1 && r1.w > r0.w + 1 && Math.abs(r1.x - r0.x) < 1e-6 && Math.abs(r1.h - r0.h) < 1e-6, `${label}: 拡大して 6px 広げても幅が変わらない ${JSON.stringify(r0)} → ${JSON.stringify(r1)}`);
      assert(pk.ready && pk.plain === 0, `${label}: 6px 広げて離した直後に、枠とぼけた所が合っていない ${JSON.stringify(pk)}`);
      // 中を 6px なぞる: 動く
      const m = await centerOfRect(r1);
      await touchDrag(page, m, { x: m.x + 6, y: m.y + 6 });
      sid = await selected(page);
      const r2 = await rectOf(sid);
      assert(r2 && r2.x > r1.x + 1 && r2.y > r1.y + 1 && Math.abs(r2.w - r1.w) < 1e-6, `${label}: 拡大して 6px なぞっても動かない ${JSON.stringify(r1)} → ${JSON.stringify(r2)}`);
      assert(await page.evaluate(() => window.__mosaic.blurReady()), `${label}: 6px 動かした後に、ぼかした絵が追いついていない`);
      notes.push(`${label} 倍率 ${z.toFixed(1)}・幅 +${(r1.w - r0.w).toFixed(1)}・位置 +${(r2.x - r1.x).toFixed(1)}`);
      await page.screenshot({ path: join(outDir, `smoke-11c-${label}.png`) });
      await undoOnce(page);
      await undoOnce(page);
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(100);
    }
    await tapImage(page, 0.7, 0.5);
    assert((await selected(page)) === 2, `右の人の四角を選べない (${await selected(page)})`);
    await fine('auto');
    await drawBox(page, 0.02, 0.3, 0.1, 0.6);
    await fine('added');
    await closePage(page);
    return notes.join('、');
  });

  await check('11d. 注視で動かしている・大きさを変えている間は、そのモザイクのぼかしを外して枠の中は元の写真。離すと新しい形でぼける（2026-12-09）', async () => {
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    await waitBlur(page);
    await tapImage(page, 0.7, 0.5);
    assert((await selected(page)) === 2, `右の人の四角を選べない (${await selected(page)})`);
    await waitBlur(page);
    // 枠の中の点のうち、ぼかした絵と元の写真の差がはっきりある点で、写真の面に出ているのがどちらに近いか
    const sample = (r) => page.evaluate((o) => {
      const M = window.__mosaic, s = M.photoSize();
      const c = document.querySelector('#editor-stage canvas'), cr = c.getBoundingClientRect(), k = c.width / cr.width;
      const g = c.getContext('2d');
      const d = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
      let checked = 0, plain = 0, blurred = 0;
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 16; j++) {
          const x = o.x + 6 + ((o.w - 12) * (i + 0.5)) / 8, y = o.y + 6 + ((o.h - 12) * (j + 0.5)) / 16;
          const base = M.previewPixel(x / s.w, y / s.h), out = M.outputPixel(x / s.w, y / s.h);
          if (d(base, out) < 30) continue;
          const p = M.imageToClient(x, y);
          const cx = Math.round((p.x - cr.left) * k), cy = Math.round((p.y - cr.top) * k);
          if (cx < 0 || cy < 0 || cx >= c.width || cy >= c.height) continue;
          const shown = [...g.getImageData(cx, cy, 1, 1).data];
          checked++;
          if (d(shown, base) < d(shown, out)) plain++; else blurred++;
        }
      }
      return { checked, plain, blurred, ready: M.blurReady() };
    }, r);
    const r0 = (await boxesOf(page)).find((b) => b.id === 2).rect;
    const before = await sample(r0);
    assert(before.checked > 10 && before.plain === 0, `なぞる前の注視で、枠の中がぼけていない ${JSON.stringify(before)}`);
    // 右の辺の印を押したまま右へ 40px（離さない）
    const e = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    const cdp = await context.newCDPSession(page);
    const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(e) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: e.x + (40 * i) / 8, y: e.y }) });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const during = await sample(r0);
    const marks = await frameMarks(page);
    await page.screenshot({ path: join(outDir, 'smoke-11d-dragging.png') });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    assert(during.checked > 10 && during.blurred === 0, `動かしている間に、枠の中にぼかしが残っている ${JSON.stringify(during)}`);
    assert(marks > 300, `動かしている間に白い枠が出ていない (${marks})`);
    // 離すと新しい形でぼける（その場で作る。2026-12-09 の 483e11e）。ぼかしは約 0.2 秒かけて現れる（現れ終わるまで待つ）。
    // 画素を読んだ後の描画は遅い（キャンバスが CPU の描画になる）ので、現れる時間そのものは 11e で見る
    await page.waitForFunction(() => !window.__mosaic.fading(), null, { timeout: 15_000, polling: 50 });
    const sid = await selected(page);
    const r1 = (await boxesOf(page)).find((b) => b.id === sid).rect;
    assert(r1.w > r0.w + 10, `大きさが変わらない ${JSON.stringify(r0)} → ${JSON.stringify(r1)}`);
    const after = await sample(r1);
    assert(after.ready && after.checked > 10 && after.plain === 0, `現れ終わった後に、新しい枠の中がぼけていない ${JSON.stringify(after)}`);
    await closePage(page);
    return `動かしている間 元の写真 ${during.plain}/${during.checked}・現れ終わり ぼけ ${after.blurred}/${after.checked}`;
  });

  await check('11e. 注視で動かして離すと、ぼかしはぼかした絵ができてから約 0.2 秒で現れ終わり、描画を続けない。新しく動かすと止まる。「動きを減らす」ならすぐぼける（2026-12-09）', async () => {
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    await waitBlur(page);
    await tapImage(page, 0.7, 0.5);
    assert((await selected(page)) === 2, `右の人の四角を選べない (${await selected(page)})`);
    await waitBlur(page);
    // 描画ごとに見張る。画素は読まない（読むと以後の描画が遅くなって、現れる時間が伸びて見える）。fading はぼかした絵ができた後の
    // 描画で立ち、現れ終わると下りる
    const watch = () => page.evaluate(() => {
      const M = window.__mosaic;
      const w = window.__fw = { started: null, ended: null, frames: 0, done: false, ts: [] };
      const t0 = performance.now();
      const tick = () => {
        const now = performance.now();
        if (M.fading()) {
          if (w.started === null) w.started = now;
          w.frames++;
          w.ts.push(Math.round(now - w.started));
        } else if (w.started !== null) { w.ended = now; w.done = true; return; }
        if (now - t0 > 8000) { w.done = true; return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const e = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    await watch();
    await touchDrag(page, e, { x: e.x + 30, y: e.y });
    await page.waitForFunction(() => window.__fw.done, null, { timeout: 12_000, polling: 20 });
    const fw = await page.evaluate(() => window.__fw);
    assert(fw.started !== null && fw.ended !== null, `離した後にぼかしが現れ始めない ${JSON.stringify(fw)}`);
    // 現れる時間は実際の時間で数える（0.2 秒。描画が遅いと、描画ごとにしか下りたと分からない）ので、描画の間隔の長さを
    // 見込む（この確認用のブラウザはソフトウェア描画で 1 描画が 0.5 秒ほどかかる。速い端末では 0.4 秒未満になる）
    const stamps = [...fw.ts, Math.round(fw.ended - fw.started)];
    const gap = Math.max(...stamps.map((t, i) => t - (stamps[i - 1] ?? 0)));
    assert(fw.ended - fw.started < 300 + 2 * gap, `ぼかしが現れ終わるまでが長い（0.2 秒 + 描画の間隔 ${gap}ms の 2 回分を超えた） ${JSON.stringify(fw)}`);
    assert(fw.frames >= 2, `現れている間の描画が 1 回だけ（現れ方がつかない） ${JSON.stringify(fw)}`);
    assert(!(await page.evaluate(() => window.__mosaic.fading())), '現れ終わった後も現れ方の状態が残っている');
    // 現れている途中で新しく動かし始めたら、現れ方は止まる（動かしている間はぼかしを外す描画に戻る）
    // （離した直後に現れている最中でなければ、この確認は飛ばす）
    const e2 = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    await touchDrag(page, e2, { x: e2.x + 20, y: e2.y });
    const e4 = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    const wasFading = await page.evaluate(() => window.__mosaic.fading());
    const cdp = await context.newCDPSession(page);
    const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(e4) });
    for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: e4.x - 6 * i, y: e4.y }) });
    assert(!wasFading || !(await page.evaluate(() => window.__mosaic.fading())), '新しく動かし始めても現れ方が続いている');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await page.waitForFunction(() => !window.__mosaic.fading(), null, { timeout: 15_000, polling: 50 });
    // 現れている途中で閉じると、現れ方は止まり、ふだんの描画
    const e3 = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    await touchDrag(page, e3, { x: e3.x + 20, y: e3.y });
    await page.locator('#ed-close').click();
    await page.waitForFunction(() => window.__mosaic.selectedArea() === null && !window.__mosaic.fading(), null, { timeout: 5000, polling: 20 });
    await closePage(page);
    return `${Math.round(fw.ended - fw.started)}ms・${fw.frames} 描画${wasFading ? '・途中で動かすと止まる' : ''}`;
  });

  await check('11f. 「動きを減らす」の設定では、離した直後からぼかしが全部出る（現れ方をつけない。2026-12-09）', async () => {
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    await waitBlur(page);
    await tapImage(page, 0.7, 0.5);
    assert((await selected(page)) === 2, `右の人の四角を選べない (${await selected(page)})`);
    await waitBlur(page);
    await page.evaluate(() => {
      window.__sawFade = false;
      const tick = () => { if (window.__mosaic.fading()) window.__sawFade = true; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const e = (await ctrlOf(page)).edges.find((k) => k.name === 'e');
    await touchDrag(page, e, { x: e.x + 30, y: e.y });
    await waitBlur(page);
    assert(!(await page.evaluate(() => window.__sawFade)), '「動きを減らす」なのに現れ方がついた');
    await closePage(page);
    return '現れ方なし';
  });

  await check('11g. 動かしている指を残したまま［閉じる］［モザイクを消す］を押しても、離したときに前のモザイクを動かさず、消す確認でそのまま消せる（最終レビュー M2）', async () => {
    const page = await openApp('?nodetector=1');
    await page.setInputFiles('#file-input', files.plain);
    await expectEditor(page);
    await drawBox(page, 0.15, 0.2, 0.45, 0.7);
    const id = await selected(page);
    assert(id !== null, '囲んだ後に注視でない');
    const regionsNow = () => page.evaluate(() => JSON.stringify(window.__mosaic.state().regions));
    const before = await regionsNow();
    const c = await page.evaluate((i) => {
      const b = window.__mosaic.boxes().find((x) => x.id === i);
      return window.__mosaic.imageToClient(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
    }, id);
    const cdp = await context.newCDPSession(page);
    const hold = async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 1 }] });
      for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + 7 * k, y: c.y, id: 1 }] });
    };
    const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // 動かしている途中に［閉じる］→ 離す: モザイクは動かず、ふだんのまま
    await hold();
    await page.click('#ed-close');
    await lift();
    await page.waitForTimeout(300);
    assert((await regionsNow()) === before, '［閉じる］の後に離すと、前のモザイクが動いた');
    assert((await selected(page)) === null, '離した後に注視に戻った');
    // もう一度注視 → 動かしている途中に［モザイクを消す］→ 離す → 確認の［消す］で消える
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForFunction((i) => window.__mosaic.selectedArea() === i, id, { timeout: 5000, polling: 50 });
    await hold();
    await page.click('#ed-remove');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    await lift();
    await page.waitForTimeout(300);
    assert((await regionsNow()) === before, '確認の間に離すと、モザイクが動いた');
    await confirmOk(page);
    assert((await regionsOf(page, 'added')) === 0, '確認の［消す］で消えない');
    await cdp.detach();
    await closePage(page);
  });

  await check('11h. 顔だけの小さなモザイク（2 割未満で作らなかった相手の顔）は、注視の枠が顔の四角に出て、少し動かしても顔の四角の大きさのまま。隣のぼかさない子はくっきり（2026-12-09）', async () => {
    // fakepeople=gone: ぼかさない子（id 1）に相手（id 2）の大部分が重なり、頭の横から見える顔だけを隠す。
    // 以前は注視の白い枠と印が相手の人の四角に出て、少し動かすと人の四角の大きさの囲んだモザイクになり、子の体がぼけた
    const page = await openApp('?nodetector=1&fakepeople=gone');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    await waitBlur(page);
    const boxes = await boxesOf(page);
    assert(boxes.length === 1 && boxes[0].kind === 'face', `顔だけのモザイクが 1 つでない: ${JSON.stringify(boxes.map((b) => [b.id, b.kind]))}`);
    const box = boxes[0];
    const opp = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2).rect);
    assert(box.rect.h < opp.h * 0.5 && box.rect.w * box.rect.h < opp.w * opp.h * 0.5, `外枠が顔の四角でない ${JSON.stringify(box.rect)}（相手 ${JSON.stringify(opp)}）`);
    // 子の体の色の境目（上下の服の境。相手の四角の中で、顔の四角の外）は、ぼけるとはっきり色が変わる。そこがくっきりか
    const sharp = () => page.evaluate(() => {
      const M = window.__mosaic;
      const d = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
      let worst = 0;
      for (const fx of [0.45, 0.5, 0.55]) for (const fy of [0.574, 0.58, 0.586]) worst = Math.max(worst, d(M.previewPixel(fx, fy), M.outputPixel(fx, fy)));
      return worst;
    });
    const s0 = await sharp();
    assert(s0 < 30, `前提: 子の体がぼけている (${s0})`);
    // 顔のモザイクをタップして注視へ。白い枠の印（四隅）は顔の四角に出る
    const c = await page.evaluate((r) => window.__mosaic.imageToClient(r.x + r.w / 2, r.y + r.h / 2), box.shape[0]);
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForFunction((i) => window.__mosaic.selectedArea() === i, box.id, { timeout: 5000, polling: 50 })
      .catch(async () => { throw new Error(`顔のモザイクのタップで注視に入らない (${await selected(page)})`); });
    await waitBlur(page);
    const ct = await ctrlOf(page);
    const want = await page.evaluate((r) => [window.__mosaic.imageToClient(r.x, r.y), window.__mosaic.imageToClient(r.x + r.w, r.y + r.h)], box.rect);
    const xs = ct.corners.map((k) => k.x), ys = ct.corners.map((k) => k.y);
    const got = [{ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }];
    assert(got.every((p, i) => Math.abs(p.x - want[i].x) < 4 && Math.abs(p.y - want[i].y) < 4), `注視の枠の印が顔の四角に無い ${JSON.stringify(got)}（顔の四角 ${JSON.stringify(want)}）`);
    await page.screenshot({ path: join(outDir, 'smoke-11h-face-focus.png') });
    // 中を少しなぞって動かす: 顔の四角の大きさの囲んだモザイクになり、それを選んだまま。子の体はくっきり
    // 注視に入ると自動で拡大するので、顔の四角の真ん中を拡大した後の画面で求め直す
    const next = await page.evaluate(() => window.__mosaic.state().nextId);
    const m = await page.evaluate((r) => window.__mosaic.imageToClient(r.x + r.w / 2, r.y + r.h / 2), box.shape[0]);
    await touchDrag(page, m, { x: m.x + 20, y: m.y });
    // 顔の × の印と囲んだモザイクを 1 つずつ足す（選ぶのは後の方。id は nextId − 1）
    await page.waitForFunction((k) => window.__mosaic.state().nextId === k + 2 && window.__mosaic.selectedArea() === k + 1, next, { timeout: 5000, polling: 50 })
      .catch(async () => { throw new Error(`動かした後に新しいモザイクを選んでいない (${await selected(page)}・${JSON.stringify(await page.evaluate(() => window.__mosaic.state().regions.at(-1)))})`); });
    const moved =await page.evaluate(() => window.__mosaic.state().regions.at(-1));
    assert(moved.kind === 'added' && Math.abs(moved.rect.w - box.rect.w) < 1e-6 && Math.abs(moved.rect.h - box.rect.h) < 1e-6 && moved.rect.x > box.rect.x + 1,
      `動かした後が顔の四角の大きさでない ${JSON.stringify(moved)}`);
    await page.waitForFunction(() => window.__mosaic.blurReady() && !window.__mosaic.fading(), null, { timeout: 20_000, polling: 50 });
    const s1 = await sharp();
    assert(s1 < 30, `少し動かしたら隣の子の体がぼけた (${s1})`);
    await page.screenshot({ path: join(outDir, 'smoke-11h-face-moved.png') });
    // 取り消しで元の顔のモザイクに戻り、それを選び直す
    await page.click('#ed-undo');
    await page.waitForFunction((i) => window.__mosaic.selectedArea() === i, box.id, { timeout: 5000, polling: 50 });
    assert((await regionsOf(page, 'added')) === 0, '取り消しで戻らない');
    // 確かめ方の前提: 相手の四角をわざと囲んでぼかすと、見ている子の体の境目ははっきり変わる（以前の不具合はこれになった）
    await closeFocus(page);
    const s = await page.evaluate(() => window.__mosaic.photoSize());
    await drawBox(page, opp.x / s.w, opp.y / s.h, (opp.x + opp.w) / s.w, (opp.y + opp.h) / s.h);
    await waitBlur(page);
    const s2 = await sharp();
    assert(s2 >= 30, `前提: 相手の四角をぼかしても、見ている所が変わらない (${s2})`);
    await closePage(page);
    return `顔の四角 ${Math.round(box.rect.w)}×${Math.round(box.rect.h)}（相手の四角 ${Math.round(opp.w)}×${Math.round(opp.h)}）`;
  });

  await check('12. ［元の写真］: 押している間だけ、ぼかしの無い写真を見せ、選んだ枠を隠す。離すと戻る', async () => {
    // fakepeople=1: 右の人（x 60〜80%）はぼかす
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    const diff = (a, b) => Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])));
    // 合成画像の縞の中（縞の端だと、注視に入ったときの自動の拡大（2026-12-09）で拡大した表示の画素が縞の端で混ざる）
    const pt = [0.733, 0.42];
    await tapImage(page, ...pt);   // 右の人のぼかしを選ぶ
    await page.waitForFunction(() => window.__mosaic.selectedArea() !== null, null, { timeout: 5000 });
    await waitBlur(page);
    await page.waitForTimeout(200);
    const orig = await page.evaluate(([x, y]) => window.__mosaic.previewPixel(x, y), pt);
    const blurred = await shownPixel(page, ...pt);
    assert(diff(blurred, orig) > 20, `前提: 右の人がぼけて見えない ${blurred} / ${orig}`);
    assert((await frameMarks(page)) > 300, '前提: 選んだ四角の枠が無い');
    const ob = await page.locator('#ed-original').boundingBox();
    assert(ob.width >= 44 && ob.height >= 44, `［元の写真］が小さい ${ob.width}×${ob.height}`);
    const release = await touchHold(page, '#ed-original');
    await page.waitForFunction(() => window.__mosaic.showingOriginal(), null, { timeout: 5000 });
    await page.waitForTimeout(200);
    const held = await shownPixel(page, ...pt);
    assert(diff(held, orig) <= 3, `押している間もぼけている ${held} / ${orig}`);
    assert((await frameMarks(page)) < 30, '押している間も枠が描かれている');
    assert((await ctrlOf(page)) === null, '押している間も印が出ている');
    assert((await page.locator('#ed-original').getAttribute('aria-pressed')) === 'true', '押している間の aria-pressed');
    await page.screenshot({ path: join(outDir, 'smoke-12-original.png') });
    await release();
    await page.waitForFunction(() => !window.__mosaic.showingOriginal(), null, { timeout: 5000 });
    await page.waitForTimeout(200);
    assert(diff(await shownPixel(page, ...pt), orig) > 20, '離してもぼけて見えない');
    assert((await frameMarks(page)) > 300, '離しても選んだ四角の枠が戻らない');
    assert(await page.locator('#ed-remove').isVisible(), '離した後に［モザイクを消す］が出ていない');
    assert((await selected(page)) !== null, '［元の写真］で注視をやめた');
    // 押している指が外れた（pointercancel）ときも戻る
    const release2 = await touchHold(page, '#ed-original');
    await page.waitForFunction(() => window.__mosaic.showingOriginal(), null, { timeout: 5000 });
    await page.evaluate(() => document.getElementById('ed-original').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })));
    assert(!(await page.evaluate(() => window.__mosaic.showingOriginal())), '指が外れても元の写真のまま');
    await release2();
    // ［仕上がり］（注視だけ。Task 11b）: 押している間だけ全部のモザイク（保存される見た目。外側も暗くしない・枠を隠す）
    // 人のいない所（2 人の間で縞の外。注視の自動の拡大の後も画面の中にある所）
    const empty = [0.48, 0.5];
    await page.waitForTimeout(200);
    const dim = await shownPixel(page, ...empty);
    const plainPx = await page.evaluate(([x, y]) => window.__mosaic.outputPixel(x, y), empty);
    assert(dim[0] < plainPx[0] * 0.7, `前提: 注視の外側が暗くない ${dim} / ${plainPx}`);
    const release3 = await touchHold(page, '#ed-final');
    await page.waitForFunction(() => window.__mosaic.showingFinished(), null, { timeout: 5000 });
    await page.waitForTimeout(200);
    assert(diff(await shownPixel(page, ...empty), plainPx) <= 3, '［仕上がり］の間も外側が暗い');
    assert(diff(await shownPixel(page, ...pt), orig) > 20, '［仕上がり］の間にモザイクがかかっていない');
    assert((await frameMarks(page)) < 30, '［仕上がり］の間も枠が描かれている');
    assert((await page.locator('#ed-final').getAttribute('aria-pressed')) === 'true', '［仕上がり］の aria-pressed');
    assert(await page.locator('#ed-remove').isDisabled(), '［仕上がり］の間も［モザイクを消す］が効く');
    await page.screenshot({ path: join(outDir, 'smoke-12-finished.png') });
    await release3();
    await page.waitForFunction(() => !window.__mosaic.showingFinished(), null, { timeout: 5000 });
    await page.waitForTimeout(200);
    assert((await shownPixel(page, ...empty))[0] < plainPx[0] * 0.7 && (await frameMarks(page)) > 300, '［仕上がり］を離しても注視の見た目に戻らない');
    // ふだんには［仕上がり］は無い
    await closeFocus(page);
    assert(!(await page.locator('#ed-final').isVisible()), 'ふだんに［仕上がり］が出ている');
    await closePage(page);
  });

  await check('19. 1 本指の切り替え（Task 12）: ✋ はなぞると写真が動き、タップでモザイクの注視。▢ はなぞると囲む。注視ではモザイクの外のなぞりで写真が動く（拡大中）。◀▶ で見えていないモザイクへ写真を動かす。写真を変えても切り替えは保つ', async () => {
    // fakepeople=1: 左の人（x 15〜35%）はぼかさない、右の人（x 60〜80%。id 2）はぼかす。写真 2 枚
    const page = await openApp('?nodetector=1&fakepeople=1');
    await page.setInputFiles('#file-input', [files.plain, files.plain]);
    await waitScreen(page, ['editor']);
    assert((await page.evaluate(() => window.__mosaic.mode())) === 'draw', '自動の道の最初が ▢ でない');
    await setMode(page, 'pan');   // ✋ のなぞりの確認から（▢ のなぞりは後で確かめる）
    const anchor = () => imagePoint(page, 0.5, 0.5);   // 写真の中央の点の画面の位置（写真が動けば変わる）
    const zoom = () => page.evaluate(() => window.__mosaic.zoom());
    // 拡大していない ✋ のなぞり: 写真は動かず、何も足さない
    const a0 = await anchor();
    const sb = await page.locator('#editor-stage').boundingBox();
    const mid = { x: sb.x + sb.width / 2, y: sb.y + sb.height / 2 };
    await touchDrag(page, { x: mid.x, y: mid.y - 10 }, { x: mid.x - 60, y: mid.y + 30 });
    const a1 = await anchor();
    assert(Math.hypot(a1.x - a0.x, a1.y - a0.y) < 1 && (await regionsOf(page, 'added')) === 0 && (await selected(page)) === null, '拡大していない ✋ のなぞりで何か起きた');
    // 2 本指で拡大（どちらの切り替えでも）。✋ の 1 本指のなぞりで写真が動き、モザイクは増えない
    await pinch(page, mid, 60, 220);
    assert((await zoom()) > 1.5, `2 本指で拡大しない (${await zoom()})`);
    const b0 = await anchor();
    await touchDrag(page, { x: mid.x, y: mid.y }, { x: mid.x + 80, y: mid.y + 20 });
    const b1 = await anchor();
    assert(b1.x - b0.x > 40, `✋ のなぞりで写真が動かない ${Math.round(b0.x)} → ${Math.round(b1.x)}`);
    assert((await regionsOf(page, 'added')) === 0 && (await selected(page)) === null, '✋ のなぞりで囲んだ');
    // ✋ のタップはモザイクの注視
    const rp = await page.evaluate(() => {
      const s = window.__mosaic.photoSize();
      return window.__mosaic.imageToClient(s.w * 0.7, s.h * 0.5);
    });
    let tapAt = rp;
    if (rp.x < sb.x || rp.x > sb.x + sb.width || rp.y < sb.y || rp.y > sb.y + sb.height) {
      // 拡大で右の人が画面の外なら、写真を左へ動かしてからタップする
      await touchDrag(page, { x: mid.x + 60, y: mid.y }, { x: mid.x - 120, y: mid.y });
      tapAt = await imagePoint(page, 0.7, 0.5);
    }
    await page.touchscreen.tap(tapAt.x, tapAt.y);
    await page.waitForFunction(() => window.__mosaic.selectedArea() === 2, null, { timeout: 5000, polling: 50 });
    // 注視: モザイクの外のなぞりで写真が動く（拡大中）。注視も四角も変わらない
    const r2 = await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2).rect);
    const outside = await imagePoint(page, 0.45, 0.5);
    const c0 = await anchor();
    await touchDrag(page, outside, { x: outside.x, y: outside.y + 70 });
    const c1 = await anchor();
    assert(c1.y - c0.y > 30, `注視でモザイクの外のなぞりで写真が動かない ${Math.round(c0.y)} → ${Math.round(c1.y)}`);
    assert((await selected(page)) === 2 && JSON.stringify(await page.evaluate(() => window.__mosaic.state().regions.find((r) => r.id === 2).rect)) === JSON.stringify(r2), '注視の外のなぞりで注視・四角が変わった');
    // ◀▶ で見えていないモザイクに移ったら、倍率はそのままで写真を動かして見せる（64a33bb の stage.reveal。確かめるだけ）
    await closeFocus(page);
    // 写真の左上を見せて［＋ モザイクを足す］で足し（見えている所の中央に足す）、写真を右下へ動かして見えなくする
    const addId = await page.evaluate(() => window.__mosaic.state().nextId);
    const z0 = await zoom();
    for (let i = 0; i < 2; i++) await touchDrag(page, { x: mid.x - 100, y: mid.y - 100 }, { x: mid.x + 150, y: mid.y + 150 });
    await page.click('#ed-add');
    await page.waitForFunction((k) => window.__mosaic.selectedArea() === k, addId, { timeout: 5000, polling: 50 });
    await closeFocus(page);
    for (let i = 0; i < 2; i++) await touchDrag(page, { x: mid.x + 100, y: mid.y + 100 }, { x: mid.x - 150, y: mid.y - 150 });
    const visible = async (id) => page.evaluate((k) => {
      const b = window.__mosaic.boxes().find((q) => q.id === k);
      const c = window.__mosaic.imageToClient(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
      const r = document.getElementById('editor-stage').getBoundingClientRect();
      return c.x >= r.left && c.x <= r.right && c.y >= r.top && c.y <= r.bottom;
    }, id);
    assert(!(await visible(addId)), '前提: 足したモザイクが見えている');
    // 見えているモザイクの点をタップして注視に入り、▶ で足したモザイクまで移る
    const seen = await page.evaluate((k) => {
      const r = document.getElementById('editor-stage').getBoundingClientRect();
      for (const b of window.__mosaic.boxes()) {
        if (b.id === k) continue;
        for (const s of b.shape) {
          for (const fy of [0.5, 0.25, 0.75]) for (const fx of [0.5, 0.25, 0.75]) {
            const c = window.__mosaic.imageToClient(s.x + s.w * fx, s.y + s.h * fy);
            if (c.x > r.left + 4 && c.x < r.right - 4 && c.y > r.top + 4 && c.y < r.bottom - 4) return c;
          }
        }
      }
      return null;
    }, addId);
    assert(seen, '前提: 見えているモザイクが無い');
    await page.touchscreen.tap(seen.x, seen.y);
    await page.waitForFunction(() => window.__mosaic.selectedArea() !== null, null, { timeout: 5000, polling: 50 });
    for (let i = 0; i < 3 && (await selected(page)) !== addId; i++) await page.click('#ed-box-next');
    assert((await selected(page)) === addId, '◀▶ で足したモザイクに移れない');
    assert(await visible(addId), '◀▶ で移っても、見えていないモザイクの所へ写真を動かさない');
    // 足したモザイクは見えている幅の 1/5 で、写真の面の幅の 1/4 より狭いので、◀▶ で移ると約 1/4 まで拡大する（2026-12-09。縮小はしない）
    const wAdd = await page.evaluate((k) => {
      const b = window.__mosaic.boxes().find((q) => q.id === k);
      const a = window.__mosaic.imageToClient(b.rect.x, b.rect.y), c = window.__mosaic.imageToClient(b.rect.x + b.rect.w, b.rect.y);
      return (c.x - a.x) / document.querySelector('#editor-stage canvas').getBoundingClientRect().width;
    }, addId);
    assert((await zoom()) > z0 && Math.abs(wAdd - 0.25) < 0.01, `◀▶ で移った狭いモザイクを拡大しない（倍率 ${z0.toFixed(2)} → ${(await zoom()).toFixed(2)}・幅 ${wAdd.toFixed(3)}）`);
    await closeFocus(page);
    // ▢: なぞると囲んで注視
    await setMode(page, 'draw');
    const d0 = await anchor();
    const n0 = await regionsOf(page, 'added');
    await touchDrag(page, { x: mid.x - 40, y: mid.y - 40 }, { x: mid.x + 40, y: mid.y + 60 });
    assert((await regionsOf(page, 'added')) === n0 + 1 && (await selected(page)) !== null, '▢ のなぞりで囲まない');
    const d1 = await anchor();
    assert(Math.hypot(d1.x - d0.x, d1.y - d0.y) < 1, '▢ のなぞりで写真が動いた');
    await page.screenshot({ path: join(outDir, 'smoke-19-draw.png') });
    await closeFocus(page);
    // 写真を変えても切り替えは保つ（初めの ▢ に戻ったのと区別するため、✋ にしてから移る）
    await setMode(page, 'pan');
    await page.click('#ed-next');
    await page.waitForFunction(() => document.getElementById('stage-busy').hidden && window.__mosaic.state()?.regions.filter((r) => r.kind === 'added').length === 0, null, { timeout: 20_000, polling: 50 });
    assert((await page.evaluate(() => window.__mosaic.mode())) === 'pan', '写真を変えたら切り替えが戻った');
    await closePage(page);
  });

  await check('8. 色は次回に引き継がない: 写真を選び直すたびにタップから始める。以前の版が保存した色は読まずに消す。人がいない写真', async () => {
    const page = await openApp('?fakepeople=team');
    const stored = (p) => p.evaluate(() => localStorage.getItem('photo-mosaic.team.v2'));
    // 以前の版が保存した色があっても、アプリを開くと消す
    await page.evaluate(() => localStorage.setItem('photo-mosaic.team.v2', '{"picks":[],"rule":"same"}'));
    await page.reload();
    assert((await stored(page)) === null, '以前の版が保存した色が残っている');
    assert(await page.locator('#btn-reteam').count() === 0, 'はじめの画面に色の選び直しボタンが残っている');
    const choose = async () => {
      await page.click('#btn-auto');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-pick')]);
      await chooser.setFiles(files.plain);
      await waitScreen(page, ['setup']);
    };
    await choose();
    await tapAndWait(page, 'teamDark', 2);
    await page.click('#setup-next');
    await waitScreen(page, ['editor']);
    assert(JSON.stringify(await keptIds(page)) === '[1,2]', `残す人 ${await keptIds(page)}`);
    await page.click('#ed-prev');
    await waitScreen(page, ['start']);
    // 写真を選び直すと、前の回の色は使わない（誰も明るくない状態から）
    await choose();
    assert((await litIds(page)).length === 0 && (await text(page, '#setup-status')).trim() === '', `前の回の色で明るい人: ${await litIds(page)}`);
    await page.screenshot({ path: join(outDir, 'smoke-8-setup-fresh.png') });
    await page.click('#setup-next');
    await waitScreen(page, ['editor']);
    assert((await keptIds(page)).length === 0 && (await stored(page)) === null, '前の回の色が残った・保存された');
    // 人がいない写真: 選ぶ画面を出さずに編集画面へ（最終レビュー I2）
    const missing = await openApp('?nodetector=1');
    await missing.setInputFiles('#file-input', files.plain);
    await expectEditor(missing);
    await closePage(missing);
    // はじめの写真で人がいなければ編集画面（選んだ写真として扱う）。次の人がいる写真へ移ると選ぶ画面を出し、［＜］は 1 枚目の
    // 編集画面（手で囲んだモザイクはそのまま）、もう一度移って選んで確認すると編集画面（1 本指の切り替えは保つ）。
    // 3 枚目も選ぶ画面（写真ごと）で、2 枚目で確認した色の人が最初から明るい
    const later = await openApp('?fakepeople=teamlater');
    await later.setInputFiles('#file-input', [files.plain, files.plain, files.plain]);
    await expectEditor(later);
    assert((await text(later, '#toast-text')) === '人を見つけられませんでした。自分で囲んでください。', `はじめの写真の案内: ${await text(later, '#toast-text')}`);
    await drawBox(later, 0.2, 0.3, 0.6, 0.7);
    await closeFocus(later);
    await later.click('#ed-next');
    await waitScreen(later, ['setup']);
    assert((await litIds(later)).length === 0, `選ぶ画面で明るい人: ${await litIds(later)}`);
    await later.click('#setup-prev');
    await later.waitForFunction(() => window.__mosaic.screen() === 'editor' && document.getElementById('stage-busy').hidden && window.__mosaic.state()?.regions.length === 1, null, { timeout: 20_000, polling: 50 });
    assert((await regionsOf(later, 'added')) === 1, '［<］で戻ったら囲んだモザイクが無い');
    await later.click('#ed-next');
    await waitScreen(later, ['setup']);
    await tapAndWait(later, 'teamDark', 2);
    await later.click('#setup-next');
    await waitScreen(later, ['editor']);
    assert((await keptCount(later)) === 2, `ぼかさない人 ${await keptCount(later)}`);
    assert((await later.evaluate(() => window.__mosaic.mode())) === 'draw', '選ぶ画面の後に 1 本指の切り替えが戻った');
    await later.click('#ed-next');
    await later.waitForFunction(() => window.__mosaic.screen() === 'setup' && window.__mosaic.index() === 2, null, { timeout: 20_000, polling: 50 });
    assert(JSON.stringify(await litIds(later)) === '[1,2]', `3 枚目の選ぶ画面で最初から明るい人: ${await litIds(later)}`);
    await later.click('#setup-next');
    await waitScreen(later, ['editor']);
    assert((await keptCount(later)) === 2, `3 枚目のぼかさない人 ${await keptCount(later)}`);
    await closePage(later);
    await closePage(page);
  });

  // 保存した色を消してから、写真を選んで設定画面を開く
  async function freshSetup() {
    const page = await openApp('?fakepeople=team');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['setup']);
    return page;
  }

  await check('9. 色を見分けに使えない人（別の色の服 2）もタップすれば残す（色は足さない・案内なし）。黒の人は同じ服の色として足す', async () => {
    const page = await freshSetup();
    await tapAndWait(page, 'other2', 1);
    assert(JSON.stringify(await litIds(page)) === '[5]' && (await text(page, '#setup-status')).trim() === '1人', `別の色の服 2 の人: ${await litIds(page)}`);
    assert(!(await page.locator('#setup-toast').isVisible()), `案内が出た: ${await text(page, '#setup-toast-text')}`);
    await page.screenshot({ path: join(outDir, 'smoke-9-unusable-kept.png') });
    await tapAndWait(page, 'black', 2);   // 黒（目印は無いが、重なりのない私服らしい枠）→「同じ服」の色
    await page.click('#setup-next');
    await waitScreen(page, ['editor']);
    const st = await page.evaluate(() => window.__mosaic.state().regions.map((r) => r.hide));
    assert(JSON.stringify(st) === JSON.stringify([true, true, false, true, false]), `編集画面: ${st}`);
    const team9 = await page.evaluate(() => window.__mosaic.team());
    assert(team9 && team9.picks.length === 1 && team9.picks[0].bins === null, `その回の色が違う ${JSON.stringify(team9)?.slice(0, 80)}`);
    await closePage(page);
  });

  await check('10. 色を見分けに使える人がいなくても、タップした人だけを残して編集画面へ（色なし）', async () => {
    const page = await freshSetup();
    await tapAndWait(page, 'other2', 1);
    await page.click('#setup-next');
    await waitScreen(page, ['editor']);
    assert(JSON.stringify(await keptIds(page)) === '[5]', `ぼかさない人: ${await keptIds(page)}`);
    assert((await page.evaluate(() => window.__mosaic.team())) === null, '見分けに使えない人の色を使った');
    await closePage(page);
  });

  await check('21. 写真ごとに残す人を選ぶ（2026-12-09）: どの写真も初めは選ぶ画面で、前に確認した色の人が最初から明るい（めくっただけの写真も）。選び方はその写真だけ。［＜］［＞］は選んだ写真なら編集画面、確認せずに離れた写真は下書きのまま選ぶ画面', async () => {
    const page = await openApp('?fakepeople=team');
    await page.setInputFiles('#file-input', [files.plain, files.plain, files.plain, files.plain]);
    await waitScreen(page, ['setup']);
    const at = (i, name) => page.waitForFunction(([k, n]) => window.__mosaic.screen() === n && window.__mosaic.index() === k && document.querySelector(n === 'setup' ? '#setup-busy' : '#stage-busy').hidden, [i, name], { timeout: 20_000, polling: 50 });
    // 上は編集画面と同じ［＜］「n / N」［＞］（同じ部品）
    assert((await text(page, '#setup-count')) === '1 / 4', `選ぶ画面の数: ${await text(page, '#setup-count')}`);
    const cls = (s) => page.locator(s).getAttribute('class');
    assert((await cls('#setup-prev')) === (await cls('#ed-prev')) && (await cls('#setup-count')) === (await cls('#ed-count')) && (await cls('#setup-next-photo')) === (await cls('#ed-next')), '選ぶ画面と編集画面の上の部品が違う');
    // 何もタップせずに［＞］→［＜］で 1 枚目に戻る（めくっただけ。2 枚目は下書きにしない）
    await page.click('#setup-next-photo');
    await at(1, 'setup');
    await page.click('#setup-prev');
    await at(0, 'setup');
    assert((await litIds(page)).length === 0, `めくって戻った 1 枚目で明るい人: ${await litIds(page)}`);
    // 1 枚目: チームの色 A＋黒の人をタップ（同じ服の人も明るい）→ 確認 → 1 枚目の編集画面
    await tapAndWait(page, 'teamDark', 2);
    await page.click('#setup-next');
    await at(0, 'editor');
    const kept1 = JSON.stringify(await keptIds(page));
    const boxes1 = JSON.stringify(await page.evaluate(() => window.__mosaic.boxes()));
    assert(kept1 === '[1,2]', `1 枚目の残す人 ${kept1}`);
    // ［＞］→ 2 枚目の選ぶ画面。前にめくっただけでも、1 枚目の色の人が最初から明るい
    await page.click('#ed-next');
    await at(1, 'setup');
    assert(JSON.stringify(await litIds(page)) === '[1,2]' && (await text(page, '#setup-count')) === '2 / 4', `2 枚目で最初から明るい人: ${await litIds(page)}`);
    // 2 枚目だけ変える: 色で明るい人（チームの色 A・白の袖）を外し、別の色の服 2 の人を足す → 確認
    await tapAndWait(page, 'teamLight', 1);
    await tapAndWait(page, 'other2', 2);
    await page.click('#setup-next');
    await at(1, 'editor');
    assert(JSON.stringify(await keptIds(page)) === '[1,5]', `2 枚目の残す人 ${await keptIds(page)}`);
    // ［＜］→ 1 枚目は選んだ写真なので編集画面。モザイクは変わらない
    await page.click('#ed-prev');
    await at(0, 'editor');
    assert(JSON.stringify(await keptIds(page)) === kept1, `1 枚目の残す人が変わった ${await keptIds(page)}`);
    assert(JSON.stringify(await page.evaluate(() => window.__mosaic.boxes())) === boxes1, '1 枚目のモザイクが変わった');
    // ［＞］→ 2 枚目も編集画面（選んだ写真）。［＞］→ 3 枚目は選ぶ画面
    await page.click('#ed-next');
    await at(1, 'editor');
    assert(JSON.stringify(await keptIds(page)) === '[1,5]', `2 枚目の残す人が変わった ${await keptIds(page)}`);
    await page.click('#ed-next');
    await at(2, 'setup');
    // 3 枚目: 別の色の服 2 の人を足して、確認せずに［＞］→ 4 枚目の選ぶ画面 →［＜］で 3 枚目の選ぶ画面に下書きのまま戻る
    await tapAndWait(page, 'other2', 3);
    const draft = JSON.stringify(await litIds(page));
    await page.click('#setup-next-photo');
    await at(3, 'setup');
    assert(!(await page.evaluate(() => window.__mosaic.selected())), '4 枚目が選んだ写真になっている');
    await page.click('#setup-prev');
    await at(2, 'setup');
    assert(JSON.stringify(await litIds(page)) === draft, `3 枚目の下書き ${await litIds(page)} と ${draft} が違う`);
    assert(!(await page.evaluate(() => window.__mosaic.selected())), '確認せずに離れた 3 枚目が選んだ写真になっている');
    await page.screenshot({ path: join(outDir, 'smoke-21-draft.png') });
    await closePage(page);
    return `1 枚目 ${kept1}・2 枚目 [1,5]・3 枚目の下書き ${draft}`;
  });

  await check('13. 顔の守り: 後ろの人と重なった自チームの子の顔は、表示でも保存した画像でも見える', async () => {
    // dev/fakescene.js の FAKE_OVERLAP: 別の色の服 1 の人（後ろ）・チームの色 A の子（手前）・別の色の服 2 の人（後ろ）・
    // 白の子（手前）。顔は肌の四角の中心
    const kidFace = [0.10 + 0.20 * 0.5, 0.33 + 0.62 * 0.075];
    const whiteFace = [0.60 + 0.18 * 0.5, 0.35 + 0.60 * 0.075];
    const page = await openApp('?fakepeople=overlap');
    await page.evaluate(() => localStorage.clear());   // チームの色は合成のチームの色 A の子から取る
    await page.reload();
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    const px =(fn, [x, y]) => page.evaluate(([f, a, b]) => window.__mosaic[f](a, b), [fn, x, y]);
    const diff = (a, b) => Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])));
    assert((await keptCount(page)) === 1, `ぼかさない人: ${await keptCount(page)}`);
    // チームの色 A の子の顔は、後ろの人の四角の中でも元の写真のまま。白の子の顔はぼけている
    await waitBlur(page);
    assert(diff(await px('outputPixel', kidFace), await px('previewPixel', kidFace)) <= 2, 'チームの色 A の子の顔がぼけている');
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) > 20, '白の子の顔がぼけていない');
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(outDir, 'smoke-13-protect.png') });
    // 保存はすぐ。保存した画像でもチームの色 A の子の顔は元のまま
    await page.click('#ed-save');
    await waitShared(page, 1);
    const saved = await page.evaluate(async ([x, y]) => {
      const bmp = await createImageBitmap(window.__sharedFiles[0]);
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      return [...g.getImageData(Math.floor(x * bmp.width), Math.floor(y * bmp.height), 1, 1).data];
    }, kidFace);
    const orig = await px('previewPixel', kidFace);
    assert(diff(saved, orig) <= 12, `保存した画像でチームの色 A の子の顔が元と違う ${saved} / ${orig}`);
    await closePage(page);
    return `保存した顔の画素 ${saved.slice(0, 3)}（元 ${orig.slice(0, 3)}）`;
  });

  await check('16. よくある直し方: 重なってぼけた手前の人の顔は、モザイクを消すと重なった後ろの人の注視に移り、それも消して後ろの人の顔を囲み直すと見える', async () => {
    // dev/fakescene.js の FAKE_OVERLAP: 白の子（手前）の顔は、後ろの別の色の服 2 の人の四角に覆われてぼけている。
    // 別の色の服 2 の人の顔は (0.73, 0.18) あたり
    const whiteFace = [0.60 + 0.18 * 0.5, 0.35 + 0.60 * 0.075];
    const backFace = [0.58 + 0.30 * 0.5, 0.12 + 0.83 * 0.075];
    const page = await openApp('?fakepeople=overlap');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    const px = (fn, [x, y]) => page.evaluate(([f, a, b]) => window.__mosaic[f](a, b), [fn, x, y]);
    const diff = (a, b) => Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])));
    await waitBlur(page);
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) > 20, '前提: 白の子の顔がぼけていない');
    // 白の子の顔のタップ: いちばん小さい四角（白の子）を選ぶ → × → 確認 → 消す。後ろの人の四角が重なるので顔はまだぼけている
    const size = await page.evaluate(() => window.__mosaic.photoSize());
    const at = (b, [fx, fy]) => fx * size.w >= b.rect.x && fx * size.w <= b.rect.x + b.rect.w && fy * size.h >= b.rect.y && fy * size.h <= b.rect.y + b.rect.h;
    const two = (await boxesOf(page)).filter((b) => at(b, whiteFace));
    assert(two.length === 2, `白の子の顔の下の四角が 2 つでない (${two.length})`);
    await tapImage(page, ...whiteFace);
    const first = await selected(page);
    await removeSelected(page);
    await waitBlur(page);
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) > 20, '後ろの人の四角が重なっているのに顔が見えた');
    // 重なったモザイクがまだあるので、残った後ろの人のモザイクの注視に自動で移る（知らせの文は出さない。設計メモの「編集画面の並び」）
    const second = await selected(page);
    assert(second !== null && second !== first && two.some((b) => b.id === second), `重なった後ろの人のモザイクの注視に移らない (${first} → ${second})`);
    assert(!(await page.locator('#screen-editor').innerText()).includes('重なっているモザイク'), '重なりの知らせが出た');
    assert(await page.locator('#ed-box-count').isVisible(), '「モザイク N / M」が出ていない');
    await page.screenshot({ path: join(outDir, 'smoke-16-overlap-next.png') });
    // 残った後ろの人のモザイクも消す。白の子の顔が見える
    await removeSelected(page);
    await waitBlur(page);
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) <= 2, '2 つの四角を消しても白の子の顔がぼけている');
    // 後ろの人の顔を指で囲み直す（ふだんで）→ その顔はぼけ、白の子の顔は見えたまま
    if ((await selected(page)) !== null) await closeFocus(page);
    await drawBox(page, 0.64, 0.08, 0.82, 0.28);
    await waitBlur(page);
    assert(diff(await px('outputPixel', backFace), await px('previewPixel', backFace)) > 20, '囲み直した後ろの人の顔がぼけていない');
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) <= 2, '囲み直したら白の子の顔がぼけた');
    await closeFocus(page);
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(outDir, 'smoke-16-fixed.png') });
    // 取り消し 3 回で元に戻る（囲む・消す・消す）
    for (let i = 0; i < 3; i++) await page.click('#ed-undo');
    await waitBlur(page);
    assert(diff(await px('outputPixel', whiteFace), await px('previewPixel', whiteFace)) > 20, '取り消しで元に戻らない');
    await closePage(page);
  });

  for (const [dev, tag] of [['iPhone 13', 'i13'], ['iPhone SE (3rd gen)', 'se3'], ['iPhone SE', 'se1']]) await check(`17. ${dev} の大きさ: 案内・お知らせ・注視の段が写真にも下のボタンにも重ならず、ボタンが画面に収まり、ふだんと注視で写真が動かない`, async () => {
    const se = await browser.newContext({ ...devices[dev] });
    await se.addInitScript(INIT);
    await se.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      foreign.push(`${route.request().method()} ${url}`);
      return route.abort();
    });
    const page = await se.newPage();
    await page.goto(`${origin}/index.html?nodetector=1&fakepeople=1`);
    // はじめの画面: 説明の文とパネル 2 枚が、スクロールせずに画面に収まる（Task 10）
    await page.waitForFunction(() => [...document.querySelectorAll('.panel-btn img')].every((i) => i.complete), null, { timeout: 5000 });
    const vh0 = page.viewportSize().height;
    for (const s of ['.start-copy p', '#btn-auto', '#btn-manual', '#btn-pick']) {
      const b = await page.locator(s).boundingBox();
      assert(b && b.y >= 0 && b.y + b.height <= vh0, `はじめの画面の ${s} が画面に収まらない (${Math.round(b?.y + b?.height)} > ${vh0})`);
    }
    await noOverlap(page, '.start-copy', '.panels');
    await page.screenshot({ path: join(outDir, `smoke-17-${tag}-start.png`) });
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    const vh = page.viewportSize().height;
    const foot = await page.locator('.foot').boundingBox();
    assert(foot.y + foot.height <= vh, `下のボタンが画面の外 (${Math.round(foot.y + foot.height)} > ${vh})`);
    await noOverlap(page, '#ed-help', '#editor-stage');
    await noOverlap(page, '#ed-help', '.foot');
    const fb = (await footVisible(page)).map((b) => b.box);
    assert(fb.length === 3 && fb.every((b) => b.width >= 44 && b.height >= 44), `44px より小さいボタン ${fb.map((b) => `${Math.round(b.width)}×${Math.round(b.height)}`)}`);
    const slots0 = await footSlots(page);
    for (const sel of ['#ed-mode-pan', '#ed-mode-draw', '#ed-add']) {
      const b = await page.locator(sel).boundingBox();
      assert(b.width >= 44 && b.height >= 44, `${sel} が 44pt 未満`);
    }
    await noOverlap(page, '#ed-mode', '#editor-stage');
    await noOverlap(page, '#ed-mode', '#ed-help');
    await noOverlap(page, '#ed-add', '#editor-stage');
    await noOverlap(page, '#ed-add', '.foot');
    await noOverlap(page, '#ed-add', '#ed-help');
    const st0 = await page.locator('#editor-stage').boundingBox();
    // いちばん長いお知らせ（ボタン付き・人が見つからない案内）でも写真の面が動かず、写真にも下のボタンにも重ならない
    for (const [msg, action] of [['保存の準備ができました。', '保存する'], ['保存できませんでした。もう一度「保存」を押してください。', null], ['自動で人を見つけられませんでした。モザイクは「モザイクを足す」で足せます。', null]]) {
      await page.evaluate(([m, a]) => {
        const t = document.getElementById('toast');
        document.getElementById('toast-text').textContent = m;
        const b = document.getElementById('toast-action');
        b.textContent = a ?? '';
        b.hidden = !a;
        t.hidden = false;
      }, [msg, action]);
      await sameStage(page, '#editor-stage', st0, `長いお知らせ「${msg.slice(0, 8)}…」で写真の面が動いた`);
      await noOverlap(page, '#toast', '#editor-stage');
      await noOverlap(page, '#toast', '.foot');
    }
    await page.evaluate(() => { document.getElementById('toast').hidden = true; });
    // 囲む（注視に入る）: ［✕］［◀］［▶］［🗑］［元の写真］は 44pt 以上で写真にも下のボタンにも重ならず、写真の面は動かない
    await drawBox(page, 0.84, 0.2, 0.97, 0.45);
    await noOverlap(page, '#ed-focus', '#editor-stage');
    await noOverlap(page, '#ed-focus', '#ed-help');
    await noOverlap(page, '#ed-remove', '#editor-stage');
    await noOverlap(page, '#ed-remove', '.foot');
    for (const sel of ['#ed-undo', '#ed-final', '#ed-close', '#ed-box-prev', '#ed-box-next', '#ed-remove', '#ed-original']) {
      const b = await page.locator(sel).boundingBox();
      assert(b.width >= 44 && b.height >= 44, `${sel} が 44pt 未満 ${Math.round(b.width)}×${Math.round(b.height)}`);
    }
    // いちばん下の列の文字が切れない（ボタンの中に収まる）。位置と大きさはふだんと同じ
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.foot button')].filter((b) => !b.hidden && b.scrollWidth > b.clientWidth + 1).map((b) => b.id));
    assert(clipped.length === 0, `いちばん下の列で文字が切れる ${clipped}`);
    assert((await footSlots(page)) === slots0, `いちばん下の列の位置・大きさがふだんと違う ${slots0} → ${await footSlots(page)}`);
    await sameStage(page, '#editor-stage', st0, '注視に入ると写真の面が動いた');
    await page.screenshot({ path: join(outDir, `smoke-17-${tag}-focus.png`) });
    // 消す確認は写真に重ならない（どの四角を消すのかが見えたまま。fix round 1 M-5）
    await page.click('#ed-remove');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    await noOverlap(page, '#area-dialog .dialog', '#editor-stage');
    await page.screenshot({ path: join(outDir, `smoke-17-${tag}-confirm.png`) });
    await page.click('#area-dialog-cancel');
    await closeFocus(page);
    await sameStage(page, '#editor-stage', st0, '注視を閉じると写真の面が動いた');
    await tapImage(page, 0.7, 0.6);
    assert((await page.evaluate(() => window.__mosaic.selectedArea())) === 2, '自動の四角を選べない');
    await page.screenshot({ path: join(outDir, `smoke-17-${tag}-selected.png`) });
    csp.push(...(await page.evaluate(() => window.__csp).catch(() => [])));
    await se.close();
  });

  await check('18. 自分で囲む: モデルを読めなくても、右のパネル → 写真 → すぐ編集画面（自動のぼかし 0）→ ぼかしの無い保存の確認 → 足すボタンで足す → 注視中に写真を変えるとふだん → 保存 →［<］ではじめの画面', async () => {
    // 人と顔のモデルを読めなくする（この道は検出器の読み込みも人の検出も待たないので、読めなくても編集画面に入れる）
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log(`  [page exception] ${e.message}`));
    let modelRequests = 0, wasmRequests = 0;
    await page.route('**/models/*.tflite', (route) => { modelRequests++; return route.abort(); });
    page.on('request', (r) => { if (new URL(r.url()).pathname.endsWith('.wasm')) wasmRequests++; });
    await page.goto(`${origin}/index.html`);
    // ページを開いただけでは検出器を読み込まない
    await page.waitForTimeout(1500);
    assert(modelRequests === 0 && wasmRequests === 0, `ページを開いただけでモデル ${modelRequests}・wasm ${wasmRequests} を読もうとした`);
    // JS のモジュールはどれも CSS と同じ版（?v=）で読む（index.html の import map。最終レビュー M5）。版なしで読んだもの（同じ
    // モジュールを 2 つ読む）が無い
    const mods = await page.evaluate(() => {
      const css = document.querySelector('link[rel="stylesheet"]').href.split('?v=')[1];
      const js = performance.getEntriesByType('resource').map((e) => new URL(e.name)).filter((u) => u.pathname.startsWith('/js/'));
      return { css, n: js.length, bad: js.filter((u) => u.searchParams.get('v') !== css).map((u) => u.pathname + u.search) };
    });
    assert(mods.css && mods.n >= 20 && mods.bad.length === 0, `版の無いモジュール（${mods.n} 本中）: ${mods.bad.join(', ')}`);
    let nativeDialog = false;
    page.on('dialog', (d) => { nativeDialog = true; d.dismiss(); });
    // はじめの画面: 見出しの下の説明と、同じ見た目のパネル 2 枚（44pt 以上・絵が読める）
    const sub = (await text(page, '.start-copy p')).trim();
    assert(sub === 'すりガラスのようにぼかします。写真はどこにも送らず、このスマホの中だけで加工します。ぼかし方を選ぶと、写真を選べます。', `説明: ${sub}`);
    const labels = (await page.locator('.panel-btn').allInnerTexts()).map((t) => t.replace(/\s+/g, ''));
    assert(labels.join(',') === 'ユニフォームでAIが囲む,自分で囲む', `パネル: ${labels}`);
    const [pa, pm] = await Promise.all(['#btn-auto', '#btn-manual'].map((s) => page.locator(s).boundingBox()));
    assert(Math.abs(pa.width - pm.width) < 1 && Math.abs(pa.height - pm.height) < 1 && Math.abs(pa.y - pm.y) < 1, 'パネル 2 枚の大きさ・高さがそろっていない');
    assert(pa.width >= 44 && pa.height >= 44, 'パネルが 44pt 未満');
    assert(pm.y + pm.height <= page.viewportSize().height, `パネルが画面の外 (${Math.round(pm.y + pm.height)})`);
    const imgs = await page.evaluate(() => [...document.querySelectorAll('.panel-btn img')].map((i) => `${i.complete && i.naturalWidth}×${i.naturalHeight}`));
    assert(imgs.join(',') === '264×208,264×208', `パネルの絵: ${imgs}`);
    assert((await page.locator('.start').innerText()).includes('おすすめ') === false, '「おすすめ」が付いている');
    await page.screenshot({ path: join(outDir, 'smoke-18-start.png') });
    // パネルは選ぶだけ: 最初は左が選ばれ、右を押すと入れ替わり、押しても写真の一覧は開かない。［写真を選ぶ］は 44pt 以上・強調色
    const pressed = () => page.evaluate(() => ['btn-auto', 'btn-manual'].map((i) => document.getElementById(i).getAttribute('aria-pressed')).join(','));
    assert((await pressed()) === 'true,false', `最初の選び: ${await pressed()}`);
    let opened = false;
    page.on('filechooser', () => { opened = true; });
    await page.click('#btn-manual');
    assert((await pressed()) === 'false,true', `右を押した後の選び: ${await pressed()}`);
    await page.click('#btn-auto');
    assert((await pressed()) === 'true,false', `左を押した後の選び: ${await pressed()}`);
    await page.click('#btn-manual');
    await page.waitForTimeout(300);
    assert(!opened, 'パネルを押しただけで写真の一覧が開いた');
    assert(modelRequests === 0 && wasmRequests === 0, 'パネルを押しただけで検出器を読み込もうとした');
    const bw = (s) => page.locator(s).evaluate((e) => getComputedStyle(e).borderTopWidth);
    // 太さは端末の画素に丸められて返る（2.5px → 2px など）ので、選んでいる方が太く、強調色であることを見る
    assert(parseFloat(await bw('#btn-manual')) > parseFloat(await bw('#btn-auto')), `ふちの太さ: ${await bw('#btn-manual')} / ${await bw('#btn-auto')}`);
    const bc = (s) => page.locator(s).evaluate((e) => getComputedStyle(e).borderTopColor);
    assert((await bc('#btn-manual')) === 'rgb(143, 168, 255)' && (await bc('#btn-auto')) !== 'rgb(143, 168, 255)', `ふちの色: ${await bc('#btn-manual')} / ${await bc('#btn-auto')}`);
    const pk = await page.locator('#btn-pick').boundingBox();
    assert((await text(page, '#btn-pick')).trim() === '写真を選ぶ' && pk.height >= 52 && pk.width > pa.width * 1.8, `［写真を選ぶ］: ${Math.round(pk.width)}×${Math.round(pk.height)}`);
    await page.screenshot({ path: join(outDir, 'smoke-18-start-selected.png') });
    // 右を選んで［写真を選ぶ］ → 写真の一覧 → 選ぶとすぐ編集画面（チームの色・候補の画面を出さない）
    const t0 = Date.now();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-pick')]);
    await page.waitForTimeout(500);
    assert(modelRequests === 0 && wasmRequests === 0, '自分で囲むを選んだのに検出器を読み込もうとした');
    await page.evaluate(() => {
      document.getElementById('file-input').addEventListener('change', () => {
        const visible = !document.getElementById('start-loading').hidden;
        window.__manualLoading = visible ? document.getElementById('start-loading-text').textContent : null;
      }, { once: true });
    });
    await chooser.setFiles([files.plain, files.orient]);
    assert((await page.evaluate(() => window.__manualLoading)) === '写真を読み込んでいます', '自分で囲むときの待ち表示が違う');
    await waitScreen(page, ['editor', 'setup', 'candidates'], 20_000);
    const ms = Date.now() - t0;
    assert((await screen(page)) === 'editor', `編集画面でない: ${await screen(page)}`);
    assert(await page.evaluate(() => window.__mosaic.manual()), '自分で囲む道になっていない');
    const st = await page.evaluate(() => window.__mosaic.state());
    assert(st.regions.length === 0 && (await boxesOf(page)).length === 0, `自動のぼかしがある (${st.regions.length})`);
    assert(!(await page.locator('#toast').isVisible()), `お知らせが出た: ${await text(page, '#toast-text')}`);
    assert(await page.locator('#ed-help').isVisible() && await page.locator('#ed-add').isVisible(), '案内・足すボタンが出ていない');
    // 自分で囲む道の 1 本指の切り替えは、最初から ▢（Task 12）
    assert((await page.evaluate(() => window.__mosaic.mode())) === 'draw' && (await page.locator('#ed-mode-draw').getAttribute('aria-pressed')) === 'true', '自分で囲む道の最初が ▢ でない');
    await waitBlur(page);
    const diff = (a, b) => Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])));
    const ctr = [0.5, 0.5];
    assert(diff(await page.evaluate(([x, y]) => window.__mosaic.outputPixel(x, y), ctr), await page.evaluate(([x, y]) => window.__mosaic.previewPixel(x, y), ctr)) <= 1, '何もぼかしていないはずの写真がぼけている');
    await page.screenshot({ path: join(outDir, 'smoke-18-manual-editor.png') });
    // 1 つもぼかさずに保存 → 確認。やめる
    await page.click('#ed-save');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    assert((await text(page, '#area-dialog-text')) === 'どこにもモザイクがかかっていません。このまま保存しますか？', `確認の文言: ${await text(page, '#area-dialog-text')}`);
    await page.click('#area-dialog-cancel');
    // ［＋ モザイクを足す］→ 注視 → 閉じる → 保存（確認なし）
    await page.click('#ed-add');
    await page.waitForFunction(() => window.__mosaic.selectedArea() !== null, null, { timeout: 5000, polling: 50 });
    assert((await regionsOf(page, 'added')) === 1, '足すボタンで足せない');
    await waitBlur(page);
    await page.screenshot({ path: join(outDir, 'smoke-18-manual-added.png') });
    // 注視の間に写真を変える（上の ▶）とふだんに戻る。2 枚目も自動のぼかし 0
    await page.click('#ed-next');
    await page.waitForFunction(() => document.getElementById('stage-busy').hidden && window.__mosaic.state()?.regions.length === 0, null, { timeout: 20_000, polling: 50 });
    assert((await selected(page)) === null && (await page.locator('#ed-help').isVisible()), '注視の間に写真を変えてもふだんに戻らない');
    await page.click('#ed-prev');
    await page.waitForFunction(() => document.getElementById('stage-busy').hidden && window.__mosaic.state()?.regions.length === 1, null, { timeout: 20_000, polling: 50 });
    assert((await selected(page)) === null, '1 枚目に戻ったら注視のまま');
    // 自分で囲む道では検出器（人と顔のモデル・wasm）を読み込まない。ページを開いたときにも読み込まない（Task 10 レビュー I-2）
    assert(modelRequests === 0 && wasmRequests === 0, `自分で囲む道でモデル ${modelRequests}・wasm ${wasmRequests} を読もうとした`);
    await page.click('#ed-save');
    await waitShared(page, 1);
    assert(!(await page.locator('#area-dialog').isVisible()), 'ぼかしがあるのに確認が出た');
    // ［<］（1 枚目）ではじめの画面へ（編集したので確認をはさむ）
    await page.click('#ed-prev');
    await confirmOk(page);
    await waitScreen(page, ['start']);
    assert(!nativeDialog, 'ブラウザのダイアログが出た');
    await closePage(page);
    return `写真を選んでから編集画面まで ${ms} ms`;
  });

  await check('14. 検出器を読み込めない: 「人がいない」と違う案内、ぼかしの無い保存はアプリ内の確認、次に写真を選ぶと読み直す。はじめに戻る確認もアプリ内', async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log(`  [page exception] ${e.message}`));
    let nativeDialog = false;
    page.on('dialog', (d) => { nativeDialog = true; d.dismiss(); });
    // 人の検出のモデルだけ読めなくする（回線が切れた・途中で止まった場合）
    const model = '**/models/efficientdet_lite0.tflite';
    await page.route(model, (route) => route.abort());
    await page.goto(`${origin}/index.html`);
    const toastText = () => page.locator('#toast-text').textContent();
    const waitPhoto = () => page.waitForFunction(() => document.getElementById('stage-busy').hidden && !document.getElementById('toast').hidden, null, { timeout: 180_000, polling: 50 });
    const LOAD_FAILED = '準備に失敗しました。電波のよい所で、もう一度写真を選んでください。';
    await page.setInputFiles('#file-input', [files.plain, files.plain]);
    // はじめの写真: 自動のモザイクが無い編集画面に「準備に失敗」の案内
    await expectEditor(page, 180_000);
    await page.waitForFunction(() => !document.getElementById('toast').hidden, null, { timeout: 10_000 });
    const t0 = await toastText();
    assert(t0 === LOAD_FAILED, `はじめの写真の案内: ${t0}`);
    assert((await page.evaluate(() => window.__mosaic.boxes())).length === 0, '準備に失敗した写真にモザイクがある');
    // 2 枚目: 「人がいない」と違う案内
    await page.click('#ed-next');
    await waitPhoto();
    const t1 = await toastText();
    assert(t1 === LOAD_FAILED, `読み込めないときの案内: ${t1}`);
    // ぼかす範囲が無いまま保存 → アプリ内の確認。やめるなら保存しない
    await page.click('#ed-save');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    assert((await text(page, '#area-dialog-text')) === 'どこにもモザイクがかかっていません。このまま保存しますか？', `確認の文言: ${await text(page, '#area-dialog-text')}`);
    const btns = (await page.locator('#area-dialog button').allInnerTexts()).map((s) => s.trim());
    assert(btns.join(',') === 'やめる,保存する', `確認のボタン: ${btns}`);
    await page.screenshot({ path: join(outDir, 'smoke-14-noblur-confirm.png') });
    await page.click('#area-dialog-cancel');
    await page.waitForTimeout(300);
    assert((await page.evaluate(() => window.__shared.length)) === 0, 'やめるで保存された');
    // 開いた直後の［保存する］は受け付けない（［保存］の連打でそのまま保存しない）。少し待てば保存できる
    await page.evaluate(() => { document.getElementById('ed-save').click(); document.getElementById('area-dialog-ok').click(); });
    await page.waitForTimeout(300);
    assert((await page.evaluate(() => window.__shared.length)) === 0 && (await page.locator('#area-dialog').isVisible()), '開いた直後の［保存する］で保存された');
    await confirmOk(page);
    await waitShared(page, 1);
    // 読めるようにして、はじめの画面から写真を選び直すと、検出器を読み直す（人がいない写真の案内になる）
    await page.unroute(model);
    const loaded = [];
    page.on('response', (r) => { if (r.url().endsWith('/efficientdet_lite0.tflite')) loaded.push(r.status()); });
    await page.click('#ed-prev');   // 1 枚目へ
    await waitPhoto();
    await page.click('#ed-prev');   // 編集していないので確認なしで戻る
    await waitScreen(page, ['start']);
    await page.setInputFiles('#file-input', [files.plain, files.plain]);
    await expectEditor(page, 180_000);
    assert(loaded.includes(200), `検出器を読み直していない: ${loaded}`);
    await page.click('#ed-next');
    await waitPhoto();
    const t2 = await toastText();
    assert(t2 !== t1, `読み直した後も「準備に失敗」: ${t2}`);
    await page.click('#ed-prev');
    await waitPhoto();
    // 編集した後の「はじめの画面に戻る」はアプリ内の確認（やめるなら戻らない）
    if ((await screen(page)) === 'editor') {
      await drawBox(page, 0.2, 0.3, 0.6, 0.7);
      await page.click('#ed-prev');
      await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
      assert((await text(page, '#area-dialog-text')) === 'はじめの画面に戻りますか？編集した内容は消えます。', `戻る確認の文言: ${await text(page, '#area-dialog-text')}`);
      const b2 = (await page.locator('#area-dialog button').allInnerTexts()).map((s) => s.trim());
      assert(b2.join(',') === 'やめる,戻る', `戻る確認のボタン: ${b2}`);
      await page.click('#area-dialog-cancel');
      assert((await screen(page)) === 'editor', 'やめるで戻った');
      await page.click('#ed-prev');
      await confirmOk(page);
      await waitScreen(page, ['start']);
    }
    assert(!nativeDialog, 'window.confirm などのブラウザのダイアログが出た');
    await closePage(page);
    return `読み直した後の案内: ${t2}`;
  });

  await check('15. GPU で検出器を作れない端末: 人の検出器も顔の検出器も CPU で作り直す（js/fallback.js を両方が通る）', async () => {
    // ?nodetector=1: アプリ自身は検出器を読み込まない（ここで読み込む検出器だけにする）
    const page = await openApp('?nodetector=1');
    const r = await page.evaluate(async () => {
      // 同梱の MediaPipe の作る関数を包み、GPU で作ろうとしたら失敗させる（アプリと同じモジュールを使う）
      const v = await import('/vendor/mediapipe/vision_bundle.mjs');
      const undo = [v.ObjectDetector, v.FaceDetector].map((C) => {
        const orig = C.createFromOptions;
        const tried = [];
        C.createFromOptions = function (fs, o) {
          tried.push(o.baseOptions.delegate);
          if (o.baseOptions.delegate === 'GPU') return Promise.reject(new Error('GPU を使えない（スモークテスト）'));
          return orig.call(this, fs, o);
        };
        return { tried, restore: () => { C.createFromOptions = orig; } };
      });
      try {
        const d = await import('/js/detector.js');
        const det = await d.loadDetector('.');
        const out = { delegate: det.delegate, faceDelegate: det.faceDelegate, tried: undo.map((u) => u.tried.join('→')) };
        d.closeDetector(det);
        return out;
      } finally {
        for (const u of undo) u.restore();
      }
    });
    assert(r.delegate === 'CPU' && r.faceDelegate === 'CPU', `delegate: 人 ${r.delegate}・顔 ${r.faceDelegate}`);
    assert(r.tried.every((t) => t === 'GPU→CPU'), `作った順: ${r.tried}`);
    await page.waitForTimeout(1000);
    await closePage(page);
    return `作った順 人 ${r.tried[0]}・顔 ${r.tried[1]}`;
  });

  await check('20. 写真の一覧を開いている間は先読みだけ。選ばずに閉じても待ち表示を出さない', async () => {
    const page = await openApp('');
    const model = '**/models/efficientdet_lite0.tflite';
    let release;
    let requested = false;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(model, async (route) => {
      requested = true;
      await held;
      await route.fulfill({ body: '' });
    });
    await page.evaluate(async () => {
      const { FilesetResolver } = await import('/vendor/mediapipe/vision_bundle.mjs');
      const resolve = FilesetResolver.forVisionTasks;
      window.__setupCalls = 0;
      FilesetResolver.forVisionTasks = (...args) => {
        window.__setupCalls++;
        return resolve(...args);
      };
    });
    try {
      const [request] = await Promise.all([
        page.waitForRequest(model), page.waitForEvent('filechooser'), page.click('#btn-pick'),
      ]);
      assert(request.resourceType() === 'fetch', '写真を選ぶ前に検出器を作り始めた');
      await page.dispatchEvent('#file-input', 'cancel');
      assert(await page.locator('#btn-pick').isVisible(), '閉じた後に写真を選べない');
      assert(!(await page.locator('#start-loading').isVisible()), '選ばずに閉じると待ち表示が出る');
      assert((await page.evaluate(() => window.__setupCalls)) === 0, '写真を選ぶ前に検出器の準備が始まった');
    } finally {
      const finished = requested && page.waitForEvent('requestfinished', (request) => request.url().endsWith('/efficientdet_lite0.tflite'));
      release();
      await finished;
      await closePage(page);
    }
  });

  await check('20b. 遅い検出器でも待ち表示がすぐ出る。20 秒の案内と検出中の文言が切り替わる', async () => {
    // 時計の差し替え（page.clock）は context 全体に効くので、この項目だけ別の context で開く（後の項目のタイマーを止めない）
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    await ctx.addInitScript(INIT);
    await ctx.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
      foreign.push(`${route.request().method()} ${url}`);
      return route.abort();
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log(`  [page exception] ${e.message}`));
    await page.goto(`${origin}/index.html`);
    await page.clock.install();
    const preparing = '写真の中の人を見つける準備をしています。初めて使うときは、少し時間がかかります。';
    const finding = '写真の中の人を見つけています。';
    const slowNote = '時間がかかっています。画面を閉じずに、もう少しお待ちください。';
    await page.evaluate(async (finding) => {
      const { ObjectDetector, FaceDetector } = await import('/vendor/mediapipe/vision_bundle.mjs');
      const loading = document.getElementById('start-loading');
      const message = document.getElementById('start-loading-text');
      const seen = (window.__startCheck = { detects: 0 });
      document.addEventListener('change', () => {
        const start = performance.now();
        requestAnimationFrame(() => {
          if (!loading.hidden) seen.preparingMs = performance.now() - start;
        });
      }, { capture: true, once: true });
      new MutationObserver(() => {
        if (message.textContent === finding) requestAnimationFrame(() => { seen.findingFrame = !loading.hidden; });
      }).observe(message, { childList: true });
      const held = new Promise((resolve) => { window.__finishSetup = resolve; });
      ObjectDetector.createFromOptions = async () => {
        seen.setupAfterFrame = seen.preparingMs !== undefined;
        await held;
        return {
          close() {},
          detect(canvas) {
            if (canvas.width !== 64 || canvas.height !== 64) {
              if (++seen.detects === 1) {
                seen.findingAtFirstDetect = seen.findingFrame && message.textContent === finding;
                setTimeout(() => { seen.timerAfterDetects = seen.detects; }, 0);
              }
            }
            return { detections: [] };
          },
        };
      };
      FaceDetector.createFromOptions = async () => ({ close() {}, detect: () => ({ detections: [] }) });
    }, finding);

    try {
      await page.setInputFiles('#file-input', files.plain);
      // 0.5 秒以内かは、ページの中で測った preparingMs（change から次の描画まで）で確かめる。ここは Playwright の往復の分の余裕を持たせる
      await page.locator('#start-loading').waitFor({ state: 'visible', timeout: 5000 });
      assert((await text(page, '#start-loading-text')) === preparing, '準備中の表示が出ない');
      await page.waitForFunction(() => window.__startCheck.setupAfterFrame !== undefined);
      const start = await page.evaluate(() => window.__startCheck);
      assert(start.setupAfterFrame && start.preparingMs <= 500, `待ち表示が遅い、または設定が先: ${JSON.stringify(start)}`);
      assert(!(await page.locator('#start-actions').isVisible()), 'パネルも出ている');
      await page.clock.fastForward(18_000);
      const note = page.locator('#start-loading-note');
      assert(!(await note.isVisible()), '20 秒より前に長い待ち時間の案内が出た');
      await page.clock.fastForward(2_000);
      await note.waitFor({ state: 'visible', timeout: 1000 });
      assert((await note.textContent()) === slowNote, '長い待ち時間の案内の文言が違う');

      await page.evaluate(() => window.__finishSetup());
      await expectEditor(page);
      const done = await page.evaluate(() => window.__startCheck);
      assert(done.findingAtFirstDetect, '検出より前に「見つけています」が描画されない');
      assert(done.timerAfterDetects === 1, 'タイルの検出の合間にタイマーを実行できない');
      assert(!(await note.isVisible()) && (await note.getAttribute('hidden')) !== null, '読み込みの後も案内が残る');
      assert((await text(page, '#toast-text')) === '人を見つけられませんでした。自分で囲んでください。', '人がいないときの案内が違う');
    } finally {
      await closePage(page);
      await ctx.close();
    }
  });

  await check('20c. 本体の読み込みが終わってから写真を選べる', async () => {
    const page = await context.newPage();
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route('**/js/main.js?v=*', async (route) => {
      await held;
      await route.continue();
    });
    try {
      await page.goto(`${origin}/index.html?nodetector=1`, { waitUntil: 'commit' });
      const pick = page.locator('#btn-pick');
      await pick.waitFor({ state: 'visible' });
      assert(await pick.isDisabled(), '操作を受け取れない間にボタンが有効になった');
      release();
      await page.waitForFunction(() => !document.getElementById('btn-pick').disabled);
      await Promise.all([page.waitForEvent('filechooser'), pick.click()]);
    } finally {
      release();
      await closePage(page);
    }
  });

  await check('5. 検出器を動かしても外部への通信が 0 件（close() の後 3 秒まで）', async () => {
    const page = await context.newPage();
    // 検出器（wasm とモデル）が本当に読み込まれたことも確かめる（読み込めなくても画面は編集に進むため）
    const assets = [];
    page.on('response', (r) => { if (/\.(wasm|tflite)$/.test(new URL(r.url()).pathname)) assets.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await page.goto(`${origin}/index.html`);
    // 左のパネル（初期値）で［写真を選ぶ］を押すと、写真を選んでいる間に wasm とモデルを先読みする。
    const requested = [];
    page.on('request', (r) => { if (/\.(wasm|tflite)$/.test(new URL(r.url()).pathname)) requested.push(new URL(r.url()).pathname); });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#btn-pick')]);
    await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => /\.wasm$/.test(e.name)), null, { timeout: 30_000, polling: 100 });
    for (const asset of ['vision_wasm_internal.wasm', 'efficientdet_lite0.tflite', 'blaze_face_short_range.tflite']) {
      assert(requested.some((u) => u.endsWith('/' + asset)), `写真を選ぶ前に ${asset} の先読みが始まらない`);
    }
    await chooser.setFiles(files.plain);
    await waitScreen(page, ['editor', 'setup'], 180_000);
    const s = await screen(page);
    assert(assets.some((a) => a.startsWith('200 ') && a.endsWith('.wasm')), `wasm を読み込んでいない: ${assets.join(', ')}`);
    assert(assets.some((a) => a.startsWith('200 ') && a.endsWith('.tflite')), `モデルを読み込んでいない: ${assets.join(', ')}`);
    assert(assets.every((a) => a.startsWith('200 ')), `読み込みに失敗したものがある: ${assets.join(', ')}`);
    await page.evaluate(() => window.__mosaic.closeDetector());
    await page.waitForTimeout(3000);
    await closePage(page);
    return `検出後の画面 = ${s}、${assets.join(', ')}`;
  });

  await check('22. アプリの中のブラウザ（2026-12-10）: 見えている高さの短いスマホで、画面が見えている高さに収まり、写真の面の 1 本指・2 本指と上のバー・下のボタンからのなぞりでページがスクロールしない。LINE の UA なら openExternalBrowser=1 を付けて 1 回だけ開き直し、付いていれば開き直さない', async () => {
    const guard = async (ctx) => {
      await ctx.addInitScript(INIT);
      await ctx.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
        foreign.push(`${route.request().method()} ${url}`);
        return route.abort();
      });
    };
    // LINE の WebView のように、見えている所（visualViewport）がページの枠（600）より短い（540）。window.__vvH で変えられる
    const VISIBLE = 540;
    const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 600 } });
    await guard(ctx);
    await ctx.addInitScript((h) => {
      Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get: () => window.__vvH ?? h });
    }, VISIBLE);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log(`  [page exception] ${e.message}`));
    await page.goto(`${origin}/index.html?nodetector=1&fakepeople=1`);
    await waitScreen(page, ['start'], 10_000);
    const fit = () => page.evaluate(() => {
      const s = document.querySelector('.screen:not([hidden])').getBoundingClientRect();
      const d = document.scrollingElement;
      const ed = document.getElementById('screen-editor');
      return { h: Math.round(s.height), bottom: Math.round(s.bottom), scrollH: d.scrollHeight, inner: innerHeight, top: d.scrollTop, y: scrollY, ed: ed.scrollTop };
    });
    const still = async (what) => {
      const f = await fit();
      assert(f.top === 0 && f.y === 0, `${what}でページがスクロールした (scrollTop ${f.top}, scrollY ${f.y})`);
      assert(f.ed === 0, `${what}で編集画面が動いた (${f.ed})`);
    };
    let f = await fit();
    assert(f.h === VISIBLE && f.bottom <= VISIBLE, `はじめの画面の高さが見えている高さと違う (${f.h}, 下 ${f.bottom} / ${VISIBLE})`);
    assert(f.scrollH <= f.inner, `ページが見えている枠より高い (${f.scrollH} > ${f.inner})`);
    // はじめの画面は中でスクロールする（ページは動かない）
    const startScroll = await page.evaluate(() => { const s = document.querySelector('.start'); return s.scrollHeight - s.clientHeight; });
    const hero = await centerOf(page, '.start-copy');
    await touchDrag(page, hero, { x: hero.x, y: hero.y - 120 });
    await still('はじめの画面のなぞり');
    if (startScroll > 0) assert((await page.evaluate(() => document.querySelector('.start').scrollTop)) > 0, 'はじめの画面が中でスクロールしない');
    await page.setInputFiles('#file-input', files.plain);
    await waitScreen(page, ['editor']);
    f = await fit();
    const foot = await page.locator('.foot').boundingBox();
    assert(f.h === VISIBLE && foot.y + foot.height <= VISIBLE, `編集画面が見えている高さに収まらない (画面 ${f.h}, 下のボタン ${Math.round(foot.y + foot.height)} / ${VISIBLE})`);
    assert(f.scrollH <= f.inner, `ページが見えている枠より高い (${f.scrollH} > ${f.inner})`);
    // 写真の面: 1 本指（✋・▢）と 2 本指
    const c = await centerOf(page, '#editor-stage');
    await setMode(page, 'pan');
    await touchDrag(page, c, { x: c.x, y: c.y - 150 });
    await still('写真の面の 1 本指のなぞり（✋）');
    await pinch(page, c, 60, 240);
    await still('写真の面の 2 本指');
    assert((await page.evaluate(() => window.__mosaic.zoom())) > 1.2, '2 本指で拡大しない');
    await touchDrag(page, c, { x: c.x + 40, y: c.y + 150 });
    await still('拡大中の 1 本指のなぞり');
    await drawBox(page, 0.4, 0.3, 0.6, 0.6);
    await still('▢ で囲むなぞり');
    // 注視の枠の印をなぞる（大きさを変える）
    const sw = (await ctrlOf(page))?.corners?.find((k) => k.name === 'sw');
    assert(sw, '注視の枠の印が無い');
    const r0 = (await page.evaluate(() => window.__mosaic.boxes().find((b) => b.id === window.__mosaic.selectedArea())))?.rect;
    await touchDrag(page, sw, { x: sw.x - 30, y: sw.y + 60 });
    await still('枠の印のなぞり');
    const r1 = (await page.evaluate(() => window.__mosaic.boxes().find((b) => b.id === window.__mosaic.selectedArea())))?.rect;
    assert(r0 && r1 && r1.h > r0.h, `枠の印のなぞりで大きさが変わらない ${JSON.stringify(r0)} → ${JSON.stringify(r1)}`);
    // 上のバー・下のボタンから始めたなぞり（写真の面の外）
    for (const sel of ['#screen-editor .topbar', '#ed-undo', '#ed-original']) {
      assert(await page.locator(sel).isVisible(), `${sel} が見えない`);
      const p = await centerOf(page, sel);
      await touchDrag(page, p, { x: p.x, y: p.y - 200 });
      await touchDrag(page, p, { x: p.x, y: p.y + 200 });
      await still(`${sel} から始めたなぞり`);
    }
    // 消す確認（画面の下に出す）も見えている所に収まる
    await page.click('#ed-remove');
    await page.locator('#area-dialog').waitFor({ state: 'visible', timeout: 5000 });
    const dlg = await page.locator('#area-dialog .dialog').boundingBox();
    assert(dlg.y + dlg.height <= VISIBLE, `消す確認が見えている所の外 (${Math.round(dlg.y + dlg.height)} > ${VISIBLE})`);
    await page.click('#area-dialog-cancel');
    // 見えている高さが変わったら合わせ直す
    await page.evaluate(() => { window.__vvH = 450; visualViewport.dispatchEvent(new Event('resize')); });
    await page.waitForFunction(() => Math.round(document.querySelector('#screen-editor').getBoundingClientRect().height) === 450, null, { timeout: 3000, polling: 50 }).catch(() => {});
    f = await fit();
    assert(f.h === 450, `見えている高さが変わっても合わせ直さない (${f.h})`);
    await page.screenshot({ path: join(outDir, 'smoke-22-short.png') });
    csp.push(...(await page.evaluate(() => window.__csp).catch(() => [])));
    await ctx.close();

    // LINE の中のブラウザ（UA に「Line/<版>」）
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0';
    const line = await browser.newContext({ ...devices['iPhone 13'], userAgent: ua });
    await guard(line);
    const visit = async (path) => {
      const lp = await line.newPage();
      const docs = [], mains = [];
      lp.on('request', (r) => {
        if (r.isNavigationRequest() && r.frame() === lp.mainFrame()) docs.push(new URL(r.url()).search);
        if (new URL(r.url()).pathname === '/js/main.js') mains.push(r.url());
      });
      await lp.goto(`${origin}${path}`).catch(() => {});
      await waitScreen(lp, ['start'], 10_000);
      await lp.waitForTimeout(1000);
      const url = lp.url().slice(origin.length);
      csp.push(...(await lp.evaluate(() => window.__csp).catch(() => [])));
      await lp.close();
      return { docs, mains: mains.length, url };
    };
    const a = await visit('/index.html?nodetector=1#top');
    assert(a.docs.length === 2 && a.docs[1] === '?nodetector=1&openExternalBrowser=1', `LINE で開き直した回数・URL が違う ${JSON.stringify(a.docs)}`);
    assert(a.url === '/index.html?nodetector=1&openExternalBrowser=1#top', `開き直した後の URL が違う ${a.url}`);
    assert(a.mains === 1, `開き直す前に本体（main.js）を読んだ（${a.mains} 回）`);
    const b = await visit('/index.html?openExternalBrowser=1');
    assert(b.docs.length === 1 && b.url === '/index.html?openExternalBrowser=1', `印があっても開き直した ${JSON.stringify(b.docs)} ${b.url}`);
    await line.close();
    return `見えている高さ ${VISIBLE} → 450、LINE: ${a.docs.join(' → ')}`;
  });
} catch (e) {
  console.error(e);
  results.push({ name: '実行', ok: false });
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  server.closeAllConnections?.();
}

console.log(`\n外部への通信 ${foreign.length} 件、CSP 違反 ${csp.length} 件`);
for (const f of foreign) console.log(`  !! 外部通信を止めた: ${f}`);
for (const v of csp) console.log(`  !! CSP 違反: ${v}`);
const unknown = onlyIds ? [...onlyIds].filter((id) => !ran.has(id)) : [];
if (unknown.length) console.log(`  !! --only の番号に当たる項目が無い: ${unknown.join(', ')}`);
const failed = results.filter((r) => !r.ok).length + (foreign.length ? 1 : 0) + (csp.length ? 1 : 0) + unknown.length;
console.log(failed ? `\n失敗 ${failed} 件` : `\nすべて OK（${results.length} 項目）`);
console.log(`出力先: ${outDir}`);
process.exit(failed ? 1 : 0);
