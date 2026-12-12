// ブラウザ内の人物検出（MediaPipe Object Detector、COCO の person だけ）。写真は端末の外に出さない。
// 隠す/残すの判断はここではしない。チームの色が後から決まっても検出をやり直さずに済むよう、
// 色の特徴（torsoSig / bodySig / mark / vivid）と小ささだけを求めて返し、判断は呼び出し側が toPerson で行う。
import { FilesetResolver, ObjectDetector, FaceDetector } from '../vendor/mediapipe/vision_bundle.mjs';
import { fitWithin, makeTiles, clampRect } from './geometry.js';
import { mergePeople, describePeople, uncoveredHeads, scaleGuards, largeTileEdgeDetections } from './people.js';
import { FACE_FIND, headCrops, mergeFaces, belowZone, faceFeatures } from './faces.js';
import { newCanvas, releaseCanvas } from './render.js';
import { createWithFallback, runWithFallback } from './fallback.js';
import { yieldTask } from './timing.js';

// ---- 調整用の定数（Task 5 でサンプル写真を使って調整済み） ----
// 作業用画像の長辺。入力の解像度に結果が左右されないようにそろえる（これより小さい写真は拡大しない）
export const WORK_MAX_SIDE = 1600;
// 全体に加えてタイルでも検出する。Lite0 の入力は 320px なので、2×2 では遠くの観客・控え・線審を
// 取りこぼした（サンプルで other の 1〜2 割が未検出）。4×3 で未検出が 0 になった
export const TILE_GRID = { cols: 4, rows: 3, overlap: 0.15 };
// 点数の下限。0.1〜0.2 の検出を「ぼかすだけ」に使う案は採らなかった（Task 6d）。しきいを下げると、MediaPipe が
// 重なった検出をまとめるときに低い点数の検出も混ぜるので、0.2 以上の検出の枠まで動く（同じ点数で 20px 以上）。
// 今の枠のまま足すには検出器をもう 1 つ回すことになり、検出の時間がほぼ倍になる。しかも CPU で取りこぼした
// サンプル写真の人は 0.098 以下の検出しか無く、顔の付近にも届かなかった
export const SCORE_MIN = 0.2;
// Lite2 のほうが枠は少し正確だったが、wasm（約 15MB）と合わせると同梱物の上限（当時 20MB、Task 6e で顔検出の
// モデルを足して 20.5MB）を超えるため Lite0 int8
export const MODEL_PATH = './models/efficientdet_lite0.tflite';
// 顔の検出（Task 6e。顔を単位にした守り）。BlazeFace short range（約 230KB）
export const FACE_MODEL_PATH = './models/blaze_face_short_range.tflite';
const MAX_RESULTS = 50;
const WASM_DIR = 'vendor/mediapipe/wasm';

// 一覧を開いている間に、同梱ファイルを HTTP キャッシュに先読みする。読み込みの成否は検出器を作るときに判定する。
export async function prefetchDetectorAssets(basePath) {
  const paths = [
    `${WASM_DIR}/vision_wasm_internal.js`, `${WASM_DIR}/vision_wasm_internal.wasm`,
    MODEL_PATH, FACE_MODEL_PATH,
  ];
  await Promise.allSettled(paths.map(async (path) => {
    const response = await fetch(`${basePath}/${path.replace(/^\.\//, '')}`);
    if (response.ok) await response.blob();
  }));
}

// 作った検出器を試す 1 回の検出（fallback.js の createWithFallback の probe）
function probe(det) {
  const canvas = newCanvas(64, 64);
  try {
    det.detect(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}

async function createObjectDetector(fileset, modelAssetPath, delegate) {
  return ObjectDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: 'IMAGE',
    categoryAllowlist: ['person'],
    scoreThreshold: SCORE_MIN,
    maxResults: MAX_RESULTS,
  });
}

async function createFaceDetector(fileset, modelAssetPath, delegate) {
  return FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: 'IMAGE',
    minDetectionConfidence: FACE_FIND.detectMin,
    minSuppressionThreshold: FACE_FIND.suppress,
  });
}

// 顔の検出器。人の検出と同じ形で GPU → CPU。CPU でも作れなければ null（顔の守りなしで、Task 6d までと同じ動き＝
// ぼかす側になる）
async function loadFaceDetector(fileset, modelAssetPath, first) {
  try {
    const { detector, delegate } = await createWithFallback(
      (d) => createFaceDetector(fileset, modelAssetPath, d), probe, first, '顔の検出器');
    return { faceDetector: detector, faceDelegate: delegate };
  } catch (e) {
    console.warn('detector: 顔の検出器を作れなかった（顔の守りなしで続ける）', e);
    return { faceDetector: null, faceDelegate: null };
  }
}

// modelPath は評価用の差し替え口（省略時は MODEL_PATH）。basePath からの相対で書く。
// opts.delegate も評価用: 'CPU' なら GPU を試さずに CPU で作る（スマホで CPU に落ちたときの判定を確かめる）。
// 顔の検出器も同じ（GPU で作り、作れなければ CPU。'CPU' なら CPU だけ）。製品の画面からは指定しない。
export async function loadDetector(basePath = '.', modelPath = MODEL_PATH, opts = {}) {
  const fileset = await FilesetResolver.forVisionTasks(`${basePath}/${WASM_DIR}`);
  const modelAssetPath = `${basePath}/${modelPath.replace(/^\.\//, '')}`;
  // 人の検出器は CPU でも作れなければ例外（読み込みの失敗）
  const { detector: od, delegate } = await createWithFallback(
    (d) => createObjectDetector(fileset, modelAssetPath, d), probe, opts.delegate === 'CPU' ? 'CPU' : 'GPU', '人の検出器');
  const faceModelPath = `${basePath}/${FACE_MODEL_PATH.replace(/^\.\//, '')}`;
  const face = await loadFaceDetector(fileset, faceModelPath, opts.delegate === 'CPU' ? 'CPU' : 'GPU');
  return { objectDetector: od, delegate, fileset, modelAssetPath, faceModelPath, ...face };
}

// 検出器を閉じる（人と顔の両方）
export function closeDetector(detector) {
  detector?.objectDetector?.close();
  detector?.faceDetector?.close();
}

// 顔の検出。GPU が途中で使えなくなったら CPU に切り替えて続ける（人の検出の detectOn と同じ骨組み）
function detectFacesOn(detector, canvas) {
  return runWithFallback(detector, 'faceDetector', 'faceDelegate',
    (d) => createFaceDetector(detector.fileset, detector.faceModelPath, d), (fd) => fd.detect(canvas).detections, '顔の検出');
}

// 人の四角ごとに頭を 2 段で切り出して拡大し、顔を検出する（写真ごとに 1 回）。顔ごとに、顔の下の服の色の特徴
// （チームの色に依存しない）を元の写真の画素で求める。戻り値 [{ rect, score, mark, torsoSig, vivid }]（元の写真の座標。
// 顔の下が写真の外で特徴が無い顔は mark・torsoSig が null）
async function findFaces(detector, source, rects, workScale, sceneVivid, signal) {
  const W = source.width, H = source.height;
  const size = FACE_FIND.size;
  const crop = newCanvas(size, size);
  try {
    const cctx = crop.getContext('2d');
    cctx.imageSmoothingQuality = 'high';
    const raw = [];
    for (const c of headCrops(rects, W, H, workScale)) {
      await yieldTask(signal);
      cctx.clearRect(0, 0, size, size);
      cctx.drawImage(source, c.x, c.y, c.w, c.h, 0, 0, size, size);
      const k = c.w / size;
      for (const d of await detectFacesOn(detector, crop)) {
        raw.push({
          rect: { x: c.x + d.boundingBox.originX * k, y: c.y + d.boundingBox.originY * k, w: d.boundingBox.width * k, h: d.boundingBox.height * k },
          score: d.categories?.[0]?.score ?? 0,
        });
      }
    }
    await yieldTask(signal);
    return describeFaces(source, mergeFaces(raw), sceneVivid);
  } finally {
    crop.width = crop.height = 0;
  }
}

// 顔（[{ rect, score }]、元の写真の座標）に、顔の下の服の色の特徴を元の写真の画素で付ける。
// 顔の下が写真の外で範囲が小さすぎる顔は mark・torsoSig が null（色は不明）。スモークテストの合成の顔にも使う
export function describeFaces(source, faces, sceneVivid) {
  const W = source.width, H = source.height;
  const zone = newCanvas(1, 1);
  try {
    const zctx = zone.getContext('2d', { willReadFrequently: true });
    return faces.map((f) => {
      const R = belowZone(f.rect, W, H);
      if (R.w < 3 || R.h < 3) return { rect: f.rect, score: f.score, mark: null, torsoSig: null, vivid: 0 };
      // 範囲を含む整数の四角だけを切り出し、その中の座標で数える（元の写真の画素のまま）
      const x0 = Math.floor(R.x), y0 = Math.floor(R.y);
      const zw = Math.ceil(R.x + R.w) - x0, zh = Math.ceil(R.y + R.h) - y0;
      zone.width = zw;
      zone.height = zh;
      zctx.drawImage(source, x0, y0, zw, zh, 0, 0, zw, zh);
      const img = zctx.getImageData(0, 0, zw, zh);
      return { rect: f.rect, score: f.score, ...faceFeatures(img, { x: R.x - x0, y: R.y - y0, w: R.w, h: R.h }, sceneVivid) };
    });
  } finally {
    zone.width = zone.height = 0;
  }
}

// 人の検出。GPU が途中で使えなくなった場合（コンテキスト喪失など）は CPU に切り替えて続ける
function detectOn(detector, canvas) {
  return runWithFallback(detector, 'objectDetector', 'delegate',
    (d) => createObjectDetector(detector.fileset, detector.modelAssetPath, d), (od) => od.detect(canvas).detections, '検出');
}

function toDets(detections, tile) {
  return detections.map((d) => ({
    rect: {
      x: d.boundingBox.originX + (tile?.x ?? 0),
      y: d.boundingBox.originY + (tile?.y ?? 0),
      w: d.boundingBox.width,
      h: d.boundingBox.height,
    },
    score: d.categories[0]?.score ?? 0,
    tile,
  }));
}

// 作業用画像 work の全体と、タイル（TILE_GRID）ごとに人を検出する。detect(canvas) は検出の配列を返す関数。
// 戻り値は作業用画像の座標。tile は作業用の canvas（大きさはここで変える）
async function detectAll(detect, work, tile, signal) {
  await yieldTask(signal);
  const raw = toDets(await detect(work), null);
  const tileCtx = tile.getContext('2d');
  for (const t of makeTiles(work.width, work.height, TILE_GRID.cols, TILE_GRID.rows, TILE_GRID.overlap)) {
    await yieldTask(signal);
    tile.width = t.w;
    tile.height = t.h;
    tileCtx.drawImage(work, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    raw.push(...toDets(await detect(tile), t));
  }
  await yieldTask(signal);
  return raw;
}

// GPU で全体＋全タイルが 0 件のときは、CPU で 1 回やり直してから「0 人」と決める（最終レビュー I1）。GPU が例外を
// 出さずに空の結果を返す端末で、写真がみな「人がいない」になり、ぼかしなしで保存される側に倒れないように。
// CPU で人が見つかれば、その端末の GPU は使えないものとして以後は人と顔の検出を CPU にする。CPU でも 0 件なら
// GPU のまま（本当に人がいない写真。CPU は GPU より遅く、CPU だけの既知の見落としもあるため）。
// CPU の検出器を作れないときは例外（検出の失敗として知らせる）
async function retryOnCpu(detector, work, tile, signal) {
  let cpu = await createObjectDetector(detector.fileset, detector.modelAssetPath, 'CPU');
  try {
    const raw = await detectAll((c) => cpu.detect(c).detections, work, tile, signal);
    if (!raw.length) return raw;
    console.warn('detector: GPU では 0 件、CPU では人が見つかったため CPU に切り替える');
    detector.objectDetector?.close();
    detector.objectDetector = cpu;
    detector.delegate = 'CPU';
    cpu = null;
    if (detector.faceDetector && detector.faceDelegate !== 'CPU') {
      detector.faceDetector.close();
      detector.faceDetector = null;
      detector.faceDelegate = null;
      try {
        detector.faceDetector = await createFaceDetector(detector.fileset, detector.faceModelPath, 'CPU');
        detector.faceDelegate = 'CPU';
      } catch (e) {
        console.warn('detector: 顔の検出器を CPU で作れなかった（顔の守りなしで続ける）', e);
      }
    }
    return raw;
  } finally {
    cpu?.close();
  }
}

// 作業用画像（長辺を WORK_MAX_SIDE までに縮めた、検出と同じ大きさ）の canvas。使い終わったら releaseCanvas
function workCanvas(source) {
  const fit = fitWithin(source.width, source.height, WORK_MAX_SIDE);
  const canvas = newCanvas(fit.w, fit.h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, fit.w, fit.h);
  return { canvas, ctx, fit };
}

// 作業用画像（検出と同じ大きさ・同じ描き方）の画素と倍率（作業用画像 ÷ 元）。検出の中（analyzePhoto）と同じ画素が
// 要るときに使う（今はスモークテストの合成の人 dev/fakescene.js が、描いた人の色の特徴を求めるのに使う）。
// 設定画面でタップした子の目印は、これではなく表示用の縮小の画素（render.js の makePreview・previewImageOf）から取る
export function workImageOf(source) {
  const { canvas, ctx, fit } = workCanvas(source);
  try {
    return { img: ctx.getImageData(0, 0, fit.w, fit.h), scale: fit.scale };
  } finally {
    releaseCanvas(canvas);
  }
}

// 戻り値 { dets, guards, faces, height, rawCount, scene, workScale, faceMs }。scene と workScale は設定画面で目印を取るときに使う。
// guards は「ぼかすだけ」の安全網（people.js の uncoveredHeads。元の解像度の座標）。人ではないので dets とは分ける。
// faces は顔の検出（findFaces）。顔の検出器が無い・顔の検出に失敗したときは null（顔の守りなし）。faceMs はその時間
// opts.keepRaw: 評価用。統合前の検出（作業用画像の座標）と作業用画像の大きさも返す
export async function analyzePhoto(detector, source, opts = {}) {
  const { signal } = opts;
  const srcH = source.height;
  const { canvas: work, ctx, fit } = workCanvas(source);

  // iOS Safari は canvas の合計面積に上限があるので、使い終わった canvas は大きさを 0 にして手放す
  const tile = newCanvas(1, 1);
  let raw, img;
  try {
    raw = await detectAll((c) => detectOn(detector, c), work, tile, signal);
    if (raw.length === 0 && detector.delegate !== 'CPU') raw = await retryOnCpu(detector, work, tile, signal);
    if (signal?.aborted) throw signal.reason;
    img = ctx.getImageData(0, 0, fit.w, fit.h);
  } finally {
    releaseCanvas(tile);
    releaseCanvas(work);
  }

  const clamped = raw
    .map((d) => ({ ...d, rect: clampRect(d.rect, fit.w, fit.h) }))
    .filter((d) => d.rect.w > 0 && d.rect.h > 0);
  const merged = mergePeople(clamped, fit.w, fit.h);
  const { dets, scene } = describePeople(img, merged, fit.scale);
  let faces = null, faceMs = 0;
  if (detector.faceDetector) {
    const t = performance.now();
    try {
      faces = await findFaces(detector, source, dets.map((d) => d.rect), fit.scale, scene.vivid, signal);
    } catch (e) {
      if (signal?.aborted) throw e;
      console.warn('detector: 顔の検出に失敗した（この写真は顔の守りなし）', e);
      faces = null;
    }
    faceMs = performance.now() - t;
  }
  const rejected = largeTileEdgeDetections(merged, faces, fit);
  const kept = merged.filter((d) => !rejected.has(d));
  const guards = scaleGuards(uncoveredHeads(clamped.filter((d) => !rejected.has(d)), kept), fit.scale);
  const out = { dets: dets.filter((_, i) => !rejected.has(merged[i])), guards, faces, height: srcH, rawCount: raw.length, scene, workScale: fit.scale, faceMs };
  if (opts.keepRaw) {
    out.raw = clamped.map((d) => ({ rect: d.rect, score: d.score, tile: d.tile ?? null }));
    out.work = { w: fit.w, h: fit.h, scale: fit.scale };
  }
  if (signal) await yieldTask(signal);
  return out;
}
