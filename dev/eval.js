// 人物検出と自動分類の評価ページ（開発用）。tools/eval.mjs から headless Chrome で開く。
// このページは写真を読んで人物を検出するところまで行い、教え方ごとの評価は window.__runEval で行う。
import { loadDetector, analyzePhoto, closeDetector, MODEL_PATH } from '../js/detector.js';
import { loadPhoto, previewImageOf, releaseCanvas } from '../js/render.js';
import { guardHidden, removeBox, blurBoxes } from '../js/editor.js';
import { unionOutline } from '../js/geometry.js';
import { classifyFaces, facePlan } from '../js/faces.js';
import { composeBlur } from '../js/compose.js';
import { evaluateTeaching, appReach, otherUndetected, ownNearAlwaysGuard, evaluateFaces, setEvalScale, encodeIfExact, decodeCache, teamRecall, dumpPhoto } from './evalcore.js';

// CSP で止められた通信を記録する（tools/eval.mjs が 0 件であることを確かめる）
window.__cspViolations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
});

const params = new URLSearchParams(location.search);
const names = (params.get('imgs') ?? '').split(',').filter(Boolean);
// ?scale: 写真を拡大した組の評価（tools/eval.mjs の --scale）。評価の窓の大きさに同じ倍率を掛ける
setEvalScale(Number(params.get('scale') ?? 1));
const log = document.getElementById('log');
const out = document.getElementById('out');

function draw(canvas, bitmap, regions, pickedIds) {
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  const lw = Math.max(2, Math.round(canvas.width / 600));
  ctx.font = `${lw * 6}px sans-serif`;
  for (const r of regions) {
    // ぼかすだけの安全網は #ffe600 の細い枠（ラベルなし）。持ち主に従ってぼかさないものは #40e0ff
    if (r.kind === 'guard') {
      ctx.strokeStyle = guardHidden(regions, r) ? '#ffe600' : '#40e0ff';
      ctx.lineWidth = Math.max(1, lw / 2);
      ctx.strokeRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
      continue;
    }
    const color = r.hide ? '#ff2a2a' : '#22ff44';
    ctx.strokeStyle = color;
    ctx.lineWidth = r.small ? 1 : pickedIds.includes(r.id) ? lw * 2.5 : lw;
    ctx.strokeRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
    if (r.small) continue;
    const label = `${r.id} t${r.teamScore === null ? '-' : r.teamScore.toFixed(2)}`;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(r.rect.x, r.rect.y, ctx.measureText(label).width + 4, lw * 7);
    ctx.fillStyle = color;
    ctx.fillText(label, r.rect.x + 2, r.rect.y + lw * 6);
  }
}

// 正解の点を重ねる。own = 青丸、other = 桃色の×
function drawExpect(canvas, e) {
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2f6bff';
  for (const [x, y] of e.own ?? []) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke(); }
  ctx.strokeStyle = '#ff40ff';
  for (const [x, y] of e.other ?? []) {
    ctx.beginPath(); ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y + 8); ctx.moveTo(x + 8, y - 8); ctx.lineTo(x - 8, y + 8); ctx.stroke();
  }
}

async function main() {
  // 検出のキャッシュ（tools/evalcache.mjs が鍵を決め、読み込みの前に window.__evalCacheIn に入れる）。
  // 検出器は毎回読み込む（close() 後に外部へ通信しないことの確かめと、通信の件数を、キャッシュの有無で変えないため）。
  // 使うのは、読み込んだ検出器の delegate（人・顔）が保存したときと同じ場合だけ。
  // 例外は ?quick=1（--quick）で、全部の写真がキャッシュにあり delegate とモデルがそろうとき。検出器を読み込まない
  // （読み込みが 1 本の時間でいちばん大きいため。close() 後の通信の確かめは空になり、tools/eval.mjs が省いたものに出す）
  // __evalCacheOut: 新しく検出した写真のうち保存してよいもの（検出の途中で delegate が変わらず、顔の検出があり、
  // 読み戻して同じ値になる）。__evalCacheInfo: 写真ごとに hit / miss / stale（delegate が違う）/ off
  const cacheIn = window.__evalCacheIn ?? null;
  const ent = names.map((n) => cacheIn?.[n]);
  const same = (c) => c && c.delegate === ent[0].delegate && c.faceDelegate === ent[0].faceDelegate && c.model === ent[0].model;
  window.__evalNoDetector = params.get('quick') === '1' && names.length > 0 && ent.every(same);

  const t0 = performance.now();
  // ?cpu=1: GPU を試さずに CPU（wasm）で検出する（スマホで CPU に落ちたときの評価）
  const detector = window.__evalNoDetector
    ? { delegate: ent[0].delegate, faceDelegate: ent[0].faceDelegate, modelAssetPath: ent[0].model }
    : await loadDetector('..', params.get('model') ?? MODEL_PATH, params.get('cpu') === '1' ? { delegate: 'CPU' } : {});
  const loadMs = performance.now() - t0;

  const photos = {}, bitmaps = {};
  const meta = { delegate: detector.delegate, faceDelegate: detector.faceDelegate, model: detector.modelAssetPath, loadMs, photos: {} };
  window.__evalCacheOut = {};
  window.__evalCacheInfo = {};
  for (const name of names) {
    const res = await fetch(`/samples/${encodeURIComponent(name)}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const c = cacheIn?.[name];
    const t = performance.now();
    let r;
    if (c && c.delegate === detector.delegate && c.faceDelegate === detector.faceDelegate && c.model === detector.modelAssetPath) {
      r = decodeCache(c.data);
      window.__evalCacheInfo[name] = 'hit';
    } else {
      const before = `${detector.delegate}/${detector.faceDelegate}`;
      r = await analyzePhoto(detector, bitmap);
      window.__evalCacheInfo[name] = !cacheIn ? 'off' : c ? 'stale' : 'miss';
      const stable = before === `${detector.delegate}/${detector.faceDelegate}`;
      const data = cacheIn && stable && r.faces ? encodeIfExact(r) : null;
      if (data) window.__evalCacheOut[name] = { delegate: detector.delegate, faceDelegate: detector.faceDelegate, model: detector.modelAssetPath, data };
      else if (cacheIn) window.__evalCacheInfo[name] += '（保存しない）';
    }
    const ms = performance.now() - t;
    bitmaps[name] = bitmap;
    // タップした子の目印を取る画素: アプリの設定画面と同じく、写真の canvas（アプリと同じ loadPhoto）を表示用に縮めた画素
    // （render.js の previewImageOf。makePreview と同じ縮め方）。previewScale はその倍率（縮小 ÷ 写真）。
    // 検出は今までどおり bitmap で行う（写真の canvas は bitmap と同じ大きさであることを確かめる）
    const pc = await loadPhoto(blob);
    const fits = pc.scale === 1 && pc.canvas.width === bitmap.width && pc.canvas.height === bitmap.height;
    const size = `${pc.canvas.width}×${pc.canvas.height}、縮小 ${pc.scale}`;
    const pv = fits ? previewImageOf(pc.canvas) : null;
    releaseCanvas(pc.canvas);
    if (!fits) throw new Error(`${name}: 写真の canvas が bitmap と違う大きさ（${size}）`);
    photos[name] = {
      dets: r.dets, guards: r.guards, faces: r.faces, scene: r.scene, height: r.height, workScale: r.workScale,
      img: pv.img, previewScale: pv.k,
      W: bitmap.width, H: bitmap.height,
    };
    meta.photos[name] = { ms, faceMs: r.faceMs, faces: r.faces?.length ?? null, rawCount: r.rawCount, count: r.dets.length, guards: r.guards.length };
    log.textContent = `検出: ${name}（${Math.round(ms)}ms）`;
  }
  // 時間の 2 回目（?time2=1 のときだけ。1 回目は GPU・wasm の準備を含むため）。結果は使わず、全体と顔の検出の
  // 時間だけを測る。キャッシュを使った写真は測らない
  for (const name of params.get('time2') === '1' ? names.filter((n) => window.__evalCacheInfo[n] !== 'hit') : []) {
    const t = performance.now();
    const r = await analyzePhoto(detector, bitmaps[name]);
    meta.photos[name].ms2 = performance.now() - t;
    meta.photos[name].faceMs2 = r.faceMs;
  }
  meta.faceDelegateAfter = detector.faceDelegate;

  // payload: { expect, scenarios: { 名前: [{ name, x, y }] }, memorySources: [{ name, x, y }] }
  // 戻り値は JSON にできる形（編集状態そのものは返さず、描画用に window に残す）
  const kept = {};
  // 教え方ごとの時間（tools/eval.mjs が内訳の表に使う。結果の result.json には入れない）
  window.__evalTimes = {};
  window.__runEval = (payload) => {
    const result = {};
    for (const [sn, teach] of Object.entries(payload.scenarios)) {
      const t = performance.now();
      const r = evaluateTeaching(photos, payload.expect, teach, payload.memorySources, payload.faceExpect ?? payload.expect);
      window.__evalTimes[sn] = performance.now() - t;
      kept[sn] = r;
      result[sn] = {
        setupName: r.setupName,
        pickedIds: r.pickedIds,
        tappedIds: r.tappedIds,
        reasons: r.reasons,
        risky: r.risky,
        skipped: r.skipped,
        allPicks: r.allPicks.map((p) => ({ bins: p.bins, level: p.level })),
        picks: r.picks.map((p) => ({ bins: p.bins, level: p.level, darkFrac: p.darkFrac })),
        candidates: r.candidates.map(({ states, ...c }) => c),
      };
    }
    return result;
  };
  // 指のずれ: 自チームの顔の点の近くと slips のタップを、アプリの選ぶ画面と同じ流れで（evalcore.js の appReach。Task 11b fix round 1）
  window.__appReach = (payload) => appReach(photos, payload.expect, payload.opts);
  // 1 人タップしたときのチームの見つけ方（evalcore.js の teamRecall。Task 11a）
  window.__teamRecall = (payload) => teamRecall(photos, payload.expect, payload.faceExpect, payload.seeds);
  // node で数え直すための書き出し（tools/eval.mjs の --dump。Task 11a）。画素は base64
  window.__dumpPhoto = (name) => {
    const { meta, data } = dumpPhoto(photos[name]);
    let bin = '';
    for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
    return { meta, b64: btoa(bin) };
  };
  // 相手側の未検出（点を含む枠も安全網も無い）。教え方に関係しない
  window.__otherUndetected = (expect) => otherUndetected(photos, expect);
  window.__ownNearAlwaysGuard = (expect) => ownNearAlwaysGuard(photos, expect);
  // 教え方 sn の案 tag の判定を、写真ごとの canvas に描いて PNG（data URL）で返す
  window.__drawScenario = (sn, tag, expect) => {
    const r = kept[sn];
    const c = r.candidates.find((x) => x.tag === tag);
    const pngs = {};
    for (const name of Object.keys(c.states)) {
      const canvas = document.createElement('canvas');
      canvas.width = bitmaps[name].width;
      canvas.height = bitmaps[name].height;
      draw(canvas, bitmaps[name], c.states[name].regions, name === r.setupName ? r.pickedIds : []);
      if (expect[name]) drawExpect(canvas, expect[name]);
      pngs[name] = canvas.toDataURL('image/png');
      if (out.childElementCount < 12) {
        const fig = document.createElement('figure');
        fig.append(Object.assign(document.createElement('figcaption'), { textContent: `${sn} ${tag} ${name}` }), canvas);
        out.append(fig);
      }
    }
    return pngs;
  };
  // モザイクの計画（Task 6e・Task 12 でくり抜きに）: (1) の案 A のチームの色と判定で、正解・1 枠だけ・(1)A・囲んだ範囲・
  // coach・coach2 を数える。
  // 先に __runEval で (1) を回しておくこと。expect は顔の位置の点（--extra の写真は --faces の点）。
  // taps: { coach, coach2 } 設定画面の写真でタップする点（評価の設定から）
  let faceRun = null;
  // sweep: true ならくり抜きの見直しの値の表も数える（tools/eval.mjs の --cut-sweep。Task 12b）
  window.__faceEval = (expect, taps, sweep = false) => {
    const r = kept['(1)'];
    const a = r?.candidates?.[0];
    if (!a) throw new Error('(1) の案 A が無い（先に __runEval で (1) を回す）');
    faceRun = evaluateFaces(photos, expect, a.team, a.states, r.setupName, taps, sweep);
    return { team: { tag: a.tag, label: a.label, rule: a.team?.rule ?? null }, photos: faceRun.photos };
  };
  // ぼかしの四角の × の目視用（tools/eval.mjs の --crop）: (1)A の状態で四角 boxId を消す前と後の、保存と同じ仕上がりの
  // 点 (x, y) のまわり（一辺 2 × half）を 3 倍に拡大した PNG（data URL）
  window.__boxRemovalCrop = (name, boxId, x, y, half) => {
    const a = kept['(1)'].candidates[0];
    const state = a.states[name];
    const p = photos[name];
    const faces = classifyFaces(p.faces, a.team);
    const plan0 = facePlan(state, faces, p.W, p.H);
    const s2 = removeBox(state, boxId, plan0);
    const plan1 = facePlan(s2, faces, p.W, p.H);
    const bmp = bitmaps[name];
    const base = document.createElement('canvas');
    base.width = bmp.width; base.height = bmp.height;
    const bg = base.getContext('2d', { willReadFrequently: true });
    bg.drawImage(bmp, 0, 0);
    const orig = bg.getImageData(0, 0, bmp.width, bmp.height);
    const crop = (st, plan) => {
      const out = composeBlur(orig, st, plan, 1);
      const full = document.createElement('canvas');
      full.width = bmp.width; full.height = bmp.height;
      full.getContext('2d').putImageData(new ImageData(out.data, bmp.width, bmp.height), 0, 0);
      const c = document.createElement('canvas');
      c.width = c.height = half * 6;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(full, x - half, y - half, 2 * half, 2 * half, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    };
    return { removed: s2 !== state, before: crop(state, plan0), after: crop(s2, plan1) };
  };
  // くり抜きの目視用（写真ごと・判定 sn ごと。Task 12）: 保存と同じ composeBlur の仕上がりに、くり抜いたモザイクの形の輪郭（白）、
  // ぼかさない人の四角（点線）、穴の顔（細い枠）を重ねる。幅 1500 に縮める
  window.__drawCuts = (name, sn) => {
    const U = faceRun.union[name]?.[sn];
    if (!U) return null;
    const bmp = bitmaps[name];
    const W = bmp.width, H = bmp.height;
    const base = document.createElement('canvas');
    base.width = W; base.height = H;
    const bg = base.getContext('2d', { willReadFrequently: true });
    bg.drawImage(bmp, 0, 0);
    const out = composeBlur(bg.getImageData(0, 0, W, H), U.state, U.plan, 1);
    bg.putImageData(new ImageData(out.data, W, H), 0, 0);
    const k = 1500 / W;
    const c = document.createElement('canvas');
    c.width = 1500; c.height = Math.round(H * k);
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0, c.width, c.height);
    const line = (segs, color, w) => {
      g.strokeStyle = color; g.lineWidth = w;
      g.beginPath();
      for (const s of segs) { g.moveTo(s.x0 * k, s.y0 * k); g.lineTo(s.x1 * k, s.y1 * k); }
      g.stroke();
    };
    g.setLineDash([6, 4]);
    for (const q of U.plan.cutters) g.strokeStyle = '#22ff44', g.lineWidth = 2, g.strokeRect(q.rect.x * k, q.rect.y * k, q.rect.w * k, q.rect.h * k);
    g.setLineDash([]);
    // 作らなかった範囲の穴の顔は、顔ごとの顔のモザイク（ids は空。2026-12-09）
    const cut = blurBoxes(U.state, U.plan).filter((b) => b.ids.some((id) => U.plan.parts.has(id)) || (b.kind === 'face' && U.plan.roles[b.faceIndex]?.hole != null));
    for (const b of cut) line(unionOutline(b.shape), '#ffffff', 3);
    for (const part of U.plan.parts.values()) for (const f of part.faces) g.strokeStyle = '#ffa020', g.lineWidth = 1, g.strokeRect(f.rect.x * k, f.rect.y * k, f.rect.w * k, f.rect.h * k);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, 760, 28);
    g.fillStyle = '#fff'; g.font = '17px sans-serif';
    g.fillText(`${name} [${sn}] くり抜いたモザイク ${cut.length}（実線）・ぼかさない人（点線）・穴の顔（細い枠）`, 8, 20);
    return { png: c.toDataURL('image/png'), cut: cut.length };
  };
  log.textContent = `完了（${detector.delegate}、モデル読み込み ${Math.round(loadMs)}ms）`;
  // close() は MediaPipe が利用ログを送ろうとする時点の 1 つ。評価の最後に呼んで、外部へ通信しないことを確かめる
  // （人と顔の両方の検出器）
  window.__closeDetector = () => closeDetector(detector);
  window.__evalMeta = meta;
  window.__evalReady = true;
}

main().catch((e) => {
  log.textContent = `エラー: ${e.message}`;
  window.__evalError = String(e.stack ?? e);
});
