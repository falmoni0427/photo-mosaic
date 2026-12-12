// その回に選んだ写真の状態（写真ごとの編集状態・チームの色・表示中の 1 枚の画像）。
// 元の解像度の画像を持つのは表示中の 1 枚だけ。ほかの写真は File と検出結果・編集状態だけを持つ。
// 監督・コーチの服の記憶は Task 9 でやめた（覚えると、似た服の相手や観客がほかの写真でぼけなくなるため。js/memory.js は
// 評価だけが使う）
import { loadPhoto, makePreview, releaseCanvas, releasePreview } from '../render.js';
import { prefetchDetectorAssets, loadDetector, analyzePhoto, closeDetector as closeAll } from '../detector.js';
import { withTimeout } from '../timing.js';
import { classifyFaces, facePlan } from '../faces.js';
import { clearTeam } from '../settings.js';
import { decideAll, markChosen, stateFromDets, emptySelection, selectionTeam, sameSelection } from '../teamcolor.js';
import { emptyState } from '../editor.js';

// テスト用の口（下の flags と main.js の window.__mosaic）は、手元のサーバー（localhost・127.0.0.1）で開いたときだけ
// 使う。公開した URL に ?nodetector などを付けても、ぼかしなし・合成の人では動かない（最終レビュー M5）
export const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const params = new URLSearchParams(isLocalHost ? location.search : '');
export const flags = {
  // スモークテスト用: 検出器を読み込まない／検出の代わりに合成の人を入れる（fakepeople=1・team・overlap。
  // 中身は dev/fakescene.js）
  noDetector: params.has('nodetector') && params.get('nodetector') !== '0',
  fakePeople: params.get('fakepeople') === '1',
  fakeTeam: params.get('fakepeople') === 'team',
  fakeOverlap: params.get('fakepeople') === 'overlap',
  // 1 枚目だけ人がいない（2 枚目からは team と同じ）。人がいない 1 枚目から始めて、次の写真で選ぶ画面を出す流れの確認用
  fakeTeamLater: params.get('fakepeople') === 'teamlater',
  // 子の体の中に入って作らなかった相手のモザイクと、その顔だけの小さなモザイク（2026-12-09）
  fakeGone: params.get('fakepeople') === 'gone',
};

// Safari でサイトのデータを拒否していると localStorage に触れるだけで例外になる
function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// 色は次回に引き継がない（Task 11b fix round 1）。以前の版が保存した色は消す
clearTeam(getStorage());

export const session = {
  // failed: 人物検出の結果の知らせ。null（人がいた）/ 'none'（人が見つからなかった）/ 'load'（検出器を読み込めなかった）/
  // 'detect'（検出が失敗・時間切れ）。'load'・'detect' の写真は、編集していなければ次に開いたときに検出し直す
  // 写真ごとに残す人を選ぶ（2026-12-09。設計メモの「写真ごとに残す人を選ぶ」）:
  //   team: その写真の手がかりの色（{ picks, rule: 'mark' } か null）。モザイクの計画はこの色で作る（ほかの写真の選び方では変わらない）
  //   selected: 選ぶ画面を［モザイクを確認］で終えた、または人が見つからなかった・検出に失敗した（選ぶ画面を出さない。I2）
  //   draft: 選ぶ画面を［＜］［＞］で離れたときの選び方（teamcolor.js の sel）。次にその写真の選ぶ画面を出すときに使う
  photos: [],          // { id, file, name, state, height, scene, workScale, failed, pending, unreadable, faces, size, planCache, team, selected, draft }
  index: 0,
  current: null,       // { id, canvas, preview }
  // 次に初めて開く写真の選ぶ画面に最初から入れる手がかりの色（最後に［モザイクを確認］した、または下書きで離れた選び方の色。
  // [{ id: null, pick }]。id はその写真の人の id なので、ほかの写真では null にする）。写真を選び直すたびに空から
  picks: [],
  entryId: null,       // その回のはじめに開いた写真の id（人が見つからなかったときの知らせを分ける。最終レビュー I2）
  seq: 0,
  manual: false,        // 「自分で囲む」の道（newSession）
};

// 検出器の読み込み・1 枚の人物検出を待つ上限（最終レビュー M11）。過ぎたら失敗と同じ扱いにする（「人がいない」と
// 区別して知らせ、ぼかしなしで黙って保存できる側に倒さない）。読み込みは同梱の約 20MB で、この Mac で約 12 秒。
// 回線の遅い体育館でも待てるように長めにする。検出は、タイルや顔の切り出しを処理する合間に時間切れを判定できる。
export const LOAD_TIMEOUT_MS = 90_000;
export const DETECT_TIMEOUT_MS = 120_000;

let loadPromise = null;   // 読み込み中・読み込み済みの検出器。失敗したら null に戻し、次に写真を選んだときに読み直す
let prefetchPromise = null;

export function prefetchDetector() {
  if (flags.noDetector || fakeKind || loadPromise || prefetchPromise) return;
  prefetchPromise = prefetchDetectorAssets('.').finally(() => { prefetchPromise = null; });
}

function loadOnce() {
  if (!loadPromise) {
    const p = (async () => {
      await prefetchPromise;
      return loadDetector('.');
    })();
    loadPromise = p;
    p.catch((e) => {
      console.warn('検出器を読み込めませんでした', e);
      if (loadPromise === p) loadPromise = null;
    });
  }
  return loadPromise;
}

// 検出に使う検出器。読み込めない・LOAD_TIMEOUT_MS を過ぎたら例外。時間切れでも読み込みは続け（同じ約 20MB を
// 2 本並べて読まない）、次に呼んだときにその続きを待つ
function getDetector() {
  return withTimeout(loadOnce, LOAD_TIMEOUT_MS, '検出器の読み込み');
}

export async function closeDetector() {
  closeAll(await (loadPromise ?? Promise.resolve(null)).catch(() => null));
}

function releaseCurrent() {
  if (!session.current) return;
  releasePreview(session.current.preview);
  releaseCanvas(session.current.canvas);
  session.current = null;
}

// manual: 「自分で囲む」の道（Task 10）。人を見つけず、モザイクをかけない人を選ぶ画面も出さず、どの写真も自動のぼかし 0 で始める
export function newSession(files, { manual = false } = {}) {
  releaseCurrent();
  session.seq++;
  session.manual = manual;
  session.photos = files.map((file, i) => ({
    id: `p${i + 1}`, file, name: file.name, state: null, height: null, scene: null, workScale: 1,
    failed: null, pending: null, unreadable: false,
    // 顔の検出（detector.js の findFaces。写真ごとに固定）と写真の大きさ。顔の検出が無いときは null（穴の顔なし。くり抜きは行う）
    faces: null, size: null, planCache: null,
    team: null, selected: false, draft: null,
  }));
  session.index = 0;
  session.picks = [];
  session.entryId = null;
}

export function endSession() {
  releaseCurrent();
  session.seq++;
  session.photos = [];
  session.manual = false;
}

// テスト用の合成の人（dev/fakescene.js）。?fakepeople を付けて手元のサーバーで開いたときだけ読み込む
const fakeKind = flags.fakePeople ? '1' : flags.fakeTeam ? 'team' : flags.fakeOverlap ? 'overlap'
  : flags.fakeTeamLater ? 'teamlater' : flags.fakeGone ? 'gone' : null;
let fakeScene = null;
const loadFakeScene = () => (fakeScene ??= import('../../dev/fakescene.js'));

async function analyze(photo, canvas, onFinding) {
  photo.height = canvas.height;
  photo.size = { w: canvas.width, h: canvas.height };
  photo.faces = null;
  // まだ選んでいない写真は、最初から入れる手がかりの色で判定しておく（選ぶ画面の［モザイクを確認］で、その写真の色で判定し直す）。
  // 人が見つからなかった写真を検出し直すとき（I1）も、そのときの色で作る
  photo.team = prefillTeam();
  if (fakeKind) {
    await onFinding?.();
    const r = (await loadFakeScene()).analyzeScene(fakeKind, canvas, photo.team, session.photos.indexOf(photo));
    if (r.team) photo.team = r.team;
    if (r.scene) photo.scene = r.scene;
    if (r.workScale) photo.workScale = r.workScale;
    photo.faces = r.faces ?? null;
    photo.state = r.state;
    photo.failed = r.state.regions.some((q) => q.kind === 'person') ? null : 'none';
  } else {
    // ?nodetector（スモークテスト用）は検出器を使わず、人が見つからなかった写真と同じ扱い
    let res = null, failure = null;
    if (!flags.noDetector) {
      let detector = null;
      try {
        detector = await getDetector();
      } catch (e) {
        console.warn('検出器を読み込めませんでした', e);
        failure = 'load';
      }
      if (detector) {
        try {
          await onFinding?.();
          res = await withTimeout(async (signal) => {
            // 時間切れの検出が CPU に切り替えている途中でも、次の写真とは検出器を共有しない。
            signal.addEventListener('abort', () => { loadPromise = null; }, { once: true });
            try {
              return await analyzePhoto(detector, canvas, { signal });
            } finally {
              if (signal.aborted) closeAll(detector);
            }
          }, DETECT_TIMEOUT_MS, '人物検出');
        } catch (e) {
          console.warn('人物検出に失敗しました', e);
          failure = 'detect';
        }
      }
    }
    const dets = res?.dets ?? [];
    photo.scene = res?.scene ?? null;
    photo.workScale = res?.workScale ?? 1;
    // 安全網（統合で消した検出の頭の付近のうち、どの人の枠にも入っていない所。常にぼかす）も状態に入れる
    photo.state = stateFromDets(dets, photo.team, canvas.height, res?.guards);
    photo.faces = res?.faces ?? null;
    photo.failed = failure ?? (dets.length === 0 ? 'none' : null);
  }
}

// 写真を開く（読み込み → 初めてなら人物検出）。途中で別の写真を開いたら null（古い結果を画面に出さない）
export async function openPhoto(i, onFinding) {
  const seq = ++session.seq;
  const photo = session.photos[i];
  releaseCurrent();
  const { canvas } = await loadPhoto(photo.file);
  if (seq !== session.seq) { releaseCanvas(canvas); return null; }
  // 「自分で囲む」の道: 人を見つけない（検出器の読み込みも待たない）。顔の検出も無いので顔の守りも無く、囲んだ所はそのままぼける
  if (session.manual) {
    if (!photo.state) {
      photo.height = canvas.height;
      photo.size = { w: canvas.width, h: canvas.height };
      photo.faces = null;
      photo.failed = null;
      photo.state = emptyState();
    }
    session.index = i;
    session.current = { id: photo.id, canvas, preview: makePreview(canvas) };
    return photo;
  }
  if (fakeKind) {
    const fake = await loadFakeScene();
    if (seq !== session.seq) { releaseCanvas(canvas); return null; }
    fake.paintScene(fakeKind, canvas, i);
  }
  // 検出器を読み込めなかった・検出が失敗した写真は、まだ編集していなければ検出し直す（1 回の失敗で、その写真を
  // ずっと「人がいない」のままにしない。最終レビュー I1）
  if (photo.state && (photo.failed === 'load' || photo.failed === 'detect') && photo.state.past.length === 0) {
    photo.state = null;
    photo.faces = null;
    photo.planCache = null;
  }
  if (!photo.state) {
    photo.pending ??= analyze(photo, canvas, onFinding).finally(() => { photo.pending = null; });
    await photo.pending;
    if (seq !== session.seq) { releaseCanvas(canvas); return null; }
  }
  // 人が見つからなかった・検出に失敗した写真は、選んだ写真として扱う（選ぶ画面を出さない。後で検出し直して人が見つかっても出さない。I2）
  if (photo.failed) photo.selected = true;
  session.index = i;
  session.current = { id: photo.id, canvas, preview: makePreview(canvas) };
  return photo;
}

export function currentPhoto() {
  return session.photos[session.index] ?? null;
}

// 最初から入れる手がかりの色（session.picks。ほかの写真の人の id は持ち込まない）
const prefillPicks = () => session.picks.map((p) => ({ id: null, pick: p.pick }));
function prefillTeam() {
  return selectionTeam({ picks: session.picks });
}

// 写真の選ぶ画面で始める選び方: 下書きがあれば下書き、無ければ最初から入れる手がかりの色だけ（何もタップしていない）
export function setupSelection(photo) {
  return photo?.draft ?? { ...emptySelection(), picks: prefillPicks() };
}

// 選ぶ画面を［＜］［＞］で離れる: 選び方をその写真の下書きにし（選んだ写真にはしない）、次に初めて開く写真の色にもする。
// start: 画面を開いたときの選び方。何もタップしていなければ（同じ選び方なら）下書きにせず、色も変えない（めくっただけの写真は、
// 次に開いたときもそのときの色を最初から入れる）
export function keepDraft(photo, sel, start) {
  if (!photo || sameSelection(sel, start)) return;
  photo.draft = sel;
  session.picks = sel.picks.map((p) => ({ id: null, pick: p.pick }));
}

// 選ぶ画面の［モザイクを確認］: その写真だけを、その写真の色で判定し直し、明るい人はぼかさない・外した人はぼかす
// （利用者の操作として）。ほかの写真の状態・色は変えない。色は次に初めて開く写真に最初から入れる（端末には保存しない）
export function chooseFor(photo, sel, pickedIds) {
  const team = selectionTeam(sel);
  photo.team = team;
  photo.state = markChosen(decideAll(photo.state, team, photo.height), pickedIds, sel.removed);
  photo.selected = true;
  photo.draft = null;
  session.picks = sel.picks.map((p) => ({ id: null, pick: p.pick }));
}

// 「モザイクをかけない人を選ぶ画面」を出すか。写真ごとに、まだ選んでいない（［モザイクを確認］で終えていない）写真で出す。
// 編集・顔確認専用の合成シーンと、「自分で囲む」の道は出さない。人が見つからなかった・検出に失敗した写真（failed）は
// 選んだ写真として扱い、出さない（選べる人がいない。最終レビュー I2）
export function needsSetup(photo) {
  return Boolean(photo?.state) && !photo.failed && !photo.selected && !session.manual && !flags.fakePeople && !flags.fakeOverlap && !flags.fakeGone;
}

// 写真を移る（編集画面・選ぶ画面の［＜］［＞］）。target から同じ向きに、開ける写真を探して開く。開けない写真は飛ばし、
// 行き先が無ければ from に戻る（1 枚読めないだけで、ほかの写真の編集を捨ててはじめの画面に戻らないように）。
// busy(on, kind): 読み込み中の表示（kind: 'loading' | 'finding'）。
// 戻り値: null（どの写真も開けない）| { stale: true }（さらに別の写真を開いた）|
//   { note: null | 'skipped' | 'skippedBack' }（飛ばした写真があったときの知らせ。copy.js の EDITOR の名前）
export async function openToward(target, from, busy) {
  const n = session.photos.length;
  const dir = target >= from ? 1 : -1;
  const order = [];
  for (let i = target; i >= 0 && i < n; i += dir) order.push(i);
  if (!order.includes(from)) order.push(from);
  let skipped = false;
  for (const i of order) {
    const p = session.photos[i];
    if (p.unreadable) { skipped = true; continue; }
    // 「自分で囲む」の道は人を見つけないので、いつも「読み込んでいます」
    busy(true, p.state || session.manual ? 'loading' : 'finding');
    let photo;
    try {
      photo = await openPhoto(i);
    } catch (e) {
      console.warn('写真を読み込めませんでした', e);
      p.unreadable = true;
      skipped = true;
      continue;
    }
    // ボタンは必ず使える状態に戻す（戻さないと次に写真を選んだときに押せない）
    busy(false);
    if (!photo) return { stale: true };
    return { note: !skipped ? null : dir > 0 && i !== from ? 'skipped' : 'skippedBack' };
  }
  busy(false);
  return null;
}

// 編集状態を差し替える（その写真だけ。ほかの写真の状態は変えない）
export function commitState(photo, next) {
  photo.state = next;
}

// 写真のモザイクの計画（faces.js の facePlan。くり抜いたかけら・顔を隠す範囲。表示・保存・選ぶ・数えるが同じものを使う）。
// 顔の検出が無い写真は faces = null の計画（くり抜きは行い、穴の顔は無い。Task 12c）。state・team を省略すると、その写真の編集状態と
// その写真の手がかりの色（写真ごと。ほかの写真の選び方では作り直さない）。編集状態（regions）・色が同じ間は作り直さない
// （表示の作り直しもこれを鍵にする）
export function planOf(photo, state = photo?.state, team = photo?.team ?? null) {
  if (!photo?.size || !state) return null;
  const c = photo.planCache;
  if (c && c.regions === state.regions && c.team === team) return c.plan;
  const faces = !photo.faces ? null : c && c.team === team ? c.faces : classifyFaces(photo.faces, team);
  const plan = facePlan(state, faces, photo.size.w, photo.size.h);
  if (state === photo.state && team === (photo.team ?? null)) photo.planCache = { regions: state.regions, team, faces, plan };
  return plan;
}
