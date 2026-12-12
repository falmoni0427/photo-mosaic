// 画面の切り替えと、写真を選んでから編集画面までの流れ。入口の js/app.js が、LINE の中のブラウザから移らないときに読む
import {
  session, flags, isLocalHost, prefetchDetector, closeDetector, newSession, endSession, openPhoto, currentPhoto, needsSetup, chooseFor, planOf,
} from './ui/session.js';
import { createSetup } from './ui/setup.js';
import { createEditor } from './ui/editor.js';
import { blurBoxes } from './editor.js';
import { EDITOR, START as TEXT } from './ui/copy.js';
import { afterPaint } from './timing.js';

const $ = (id) => document.getElementById(id);

// iPhone の Safari は、touchstart を聞いていないとボタンの :active（押した手ごたえ）を出さない
document.addEventListener('touchstart', () => {}, { passive: true });

const screens = { start: $('screen-start'), setup: $('screen-setup'), editor: $('screen-editor') };
let active = 'start';
function showScreen(name) {
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  active = name;
}

const fileInput = $('file-input');
const startEls = {
  actions: $('start-actions'), loading: $('start-loading'), loadingText: $('start-loading-text'),
  slowNote: $('start-loading-note'),
  auto: $('btn-auto'), manual: $('btn-manual'), pick: $('btn-pick'), error: $('start-error'),
};

// 写真ごとに残す人を選ぶ（2026-12-09。設計メモの「写真ごとに残す人を選ぶ」）: 表示中の写真をまだ選んでいなければ
// 「モザイクをかけない人を選ぶ画面」、選んだ写真（人が見つからなかった写真も含む。I2）なら編集画面のふだんを出す。
// はじめに開いた写真・編集画面と選ぶ画面の［＜］［＞］で移った後に使う。note: 飛ばした写真の知らせの名前（copy.js の EDITOR）
function arrive(note = null) {
  if (needsSetup(currentPhoto())) {
    editor.leave();
    showScreen('setup');
    setup.show(note);
  } else {
    setup.leave();
    showScreen('editor');
    editor.show(note);
  }
}

// 選ぶ画面の［モザイクを確認］: その写真だけを、その写真の手がかりの色で判定し直し、明るい人は残し、外した人はモザイクにして
// （利用者の操作として）、その写真の編集画面のふだんへ（1 本指の切り替えは保つ）。色は端末に保存しない（その回の写真の中だけ）
const setup = createSetup({
  stage: $('setup-stage'), prev: $('setup-prev'), next: $('setup-next-photo'), count: $('setup-count'),
  status: $('setup-status'), confirm: $('setup-next'),
  busy: $('setup-busy'), busyText: $('setup-busy-text'),
  toast: { root: $('setup-toast'), icon: $('setup-toast-icon'), text: $('setup-toast-text'), action: $('setup-toast-action') },
}, {
  confirm: ({ sel, pickedIds }) => {
    chooseFor(currentPhoto(), sel, pickedIds);
    arrive();
  },
  arrive: (note) => arrive(note),
  home: (message) => goHome(message),
  askHome: () => editor.askHome(),
});

const editor = createEditor({
  stage: $('editor-stage'), prev: $('ed-prev'), next: $('ed-next'), count: $('ed-count'),
  help: $('ed-help'), remove: $('ed-remove'), add: $('ed-add'), undo: $('ed-undo'), original: $('ed-original'), save: $('ed-save'),
  close: $('ed-close'), foot: $('ed-foot'), final: $('ed-final'),
  // ふだんの 1 本指の切り替え（Task 12）
  mode: $('ed-mode'), modePan: $('ed-mode-pan'), modeDraw: $('ed-mode-draw'),
  // 写真のすぐ下の段（ふだん ed-mode・注視 ed-focus の［◀］「モザイク N / M」［▶］）と、案内の 1 行目（Task 12 の並び）
  help1: $('ed-help-1'),
  focus: $('ed-focus'), boxPrev: $('ed-box-prev'), boxNext: $('ed-box-next'), boxCount: $('ed-box-count'),
  busy: $('stage-busy'), busyText: $('stage-busy-text'),
  toast: { root: $('toast'), icon: $('toast-icon'), text: $('toast-text'), action: $('toast-action') },
  // アプリ内の確認（ぼかしの四角の ×・ぼかしの無い保存・はじめの画面に戻る）。文とボタンの名前は使うたびに入れる
  dialog: { root: $('area-dialog'), text: $('area-dialog-text'), ok: $('area-dialog-ok'), cancel: $('area-dialog-cancel') },
}, {
  home: (message) => goHome(message),
  // 写真を移った後（まだ選んでいない写真なら選ぶ画面）
  arrive: (note) => arrive(note),
});

let slowNoteTimer;
function setStartLoading(on, text = TEXT.preparing) {
  clearTimeout(slowNoteTimer);
  startEls.slowNote.hidden = true;
  startEls.loading.hidden = !on;
  startEls.actions.hidden = on;
  startEls.loadingText.textContent = text;
  if (on) slowNoteTimer = setTimeout(() => { startEls.slowNote.hidden = false; }, 20_000);
}

function goHome(message = '') {
  setup.leave();
  editor.leave();
  endSession();
  showScreen('start');
  setStartLoading(false);
  startEls.error.textContent = message;
  startEls.error.hidden = !message;
}

// mode: 'auto'（ユニフォームで AI が囲む。人を見つける → モザイクをかけない人を選ぶ → 編集）| 'manual'（自分で囲む。人を見つけず、
// 選ぶ画面も飛ばして、何もぼかさない編集画面へ。検出器の読み込みも待たない。Task 10）
async function begin(files, mode = 'auto') {
  const manual = mode === 'manual';
  startEls.error.hidden = true;
  setStartLoading(true, manual ? EDITOR.loading : TEXT.preparing);
  await afterPaint();
  newSession(files, { manual });

  async function showFinding() {
    startEls.loadingText.textContent = TEXT.finding;
    await afterPaint();
  }

  // 開けない写真は飛ばして、開ける最初の写真から始める
  let photo = null;
  let skippedAtStart = false;
  for (let i = 0; i < session.photos.length && !photo; i++) {
    try {
      photo = await openPhoto(i, showFinding);
      if (!photo) return;   // 途中で選び直した
    } catch (e) {
      console.warn('写真を読み込めませんでした', e);
      session.photos[i].unreadable = true;
      skippedAtStart = true;
    }
  }
  if (!photo) {
    goHome(TEXT.unreadable);
    return;
  }
  setStartLoading(false);
  session.entryId = photo.id;
  editor.begin();
  // 人が見つからなかった・検出に失敗した写真では選ぶ画面を出さず、自動のモザイクの無い編集画面へ（最終レビュー I2）
  arrive(skippedAtStart ? 'skipped' : null);
}

// パネルは 2 つのうち 1 つを選ぶだけ（最初は左）。写真の一覧は下の［写真を選ぶ］で開き、選んだ道で始める
// （一覧を開かずに写真が選ばれたとき（スモークテストの setInputFiles など）は自動の道）
let pickMode = null;
let chosen = 'auto';
function choosePanel(mode) {
  chosen = mode;
  startEls.auto.setAttribute('aria-pressed', String(mode === 'auto'));
  startEls.manual.setAttribute('aria-pressed', String(mode === 'manual'));
}
startEls.auto.addEventListener('click', () => choosePanel('auto'));
startEls.manual.addEventListener('click', () => choosePanel('manual'));
// iOS の利用者の操作を先に写真の一覧を開くために使う。一覧を開いている間は同梱ファイルの先読みだけ行う。
startEls.pick.addEventListener('click', () => {
  pickMode = chosen;
  fileInput.value = '';
  fileInput.click();
  if (chosen === 'auto') prefetchDetector();
});

fileInput.addEventListener('change', () => {
  const files = [...fileInput.files];
  const mode = pickMode ?? 'auto';
  pickMode = null;
  fileInput.value = '';
  if (files.length) begin(files, mode);
});
startEls.slowNote.textContent = TEXT.slowNote;
startEls.pick.disabled = false;

// スモークテスト・通し確認用の窓口（写真や結果を外へ送るものではない）。手元のサーバーで開いたときだけ置く（M5）
if (isLocalHost) window.__mosaic = {
  flags,
  screen: () => active,
  state: () => currentPhoto()?.state ?? null,
  photoSize: () => (session.current ? { w: session.current.canvas.width, h: session.current.canvas.height } : null),
  // 表示用の縮小画像の画素（割合で指定）
  previewPixel(fx, fy) {
    const p = session.current?.preview;
    if (!p) return null;
    const x = Math.min(p.base.width - 1, Math.floor(fx * p.base.width));
    const y = Math.min(p.base.height - 1, Math.floor(fy * p.base.height));
    return [...p.base.getContext('2d').getImageData(x, y, 1, 1).data];
  },
  // ぼかした表示用の画像（顔の守りを含む、編集画面に出している仕上がり）の画素（割合で指定）
  outputPixel(fx, fy) {
    const p = session.current?.preview;
    if (!p) return null;
    const x = Math.min(p.out.width - 1, Math.floor(fx * p.out.width));
    const y = Math.min(p.out.height - 1, Math.floor(fy * p.out.height));
    return [...p.out.getContext('2d').getImageData(x, y, 1, 1).data];
  },
  imageToClient: (x, y) => (active === 'setup' ? setup.stage : editor.stage).toClient(x, y),
  // 表示中の写真の手がかりの色（写真ごと）・写真の番号・選んだ写真か
  teamPickCount: () => currentPhoto()?.team?.picks.length ?? 0,
  team: () => currentPhoto()?.team ?? null,
  index: () => session.index,
  selected: () => Boolean(currentPhoto()?.selected),
  // 「モザイクをかけない人を選ぶ画面」で明るい人の id（Task 11b）
  litIds: () => setup.litIds(),
  closeDetector,
  // 編集画面のぼかした絵が、いまの状態に追いついているか（Task 8b。操作の後は後から追いつく）・選んでいるぼかしの四角・
  // ぼかしの四角の一覧（Task 9）・［元の写真］を見せているか
  blurReady: () => editor.blurReady(),
  selectedArea: () => editor.selectedId(),
  fading: () => editor.fading(),
  boxes: () => (currentPhoto()?.state ? blurBoxes(currentPhoto().state, planOf(currentPhoto())) : []),
  showingOriginal: () => editor.showingOriginal(),
  showingFinished: () => editor.showingFinished(),
  // ふだんの 1 本指の切り替え（'pan' | 'draw'）と拡大の倍率（Task 12）
  mode: () => editor.mode(),
  zoom: () => editor.zoom(),
  controls: () => editor.controls(),
  // 「自分で囲む」の道か（Task 10）
  manual: () => session.manual,
};
