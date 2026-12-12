// 編集画面（Task 9。直す道具は「ぼかしの四角」1 種類。画面の言葉は「モザイク」。Task 10 で「ふだん」と「注視」に分けた）。
// ふだん（selectedId が null）: 写真は仕上がりのまま見せる（写真の上には枠もボタンも出さない。見えているモザイクが、
//   そのまま保存されるもの）。
//   1 本指のタップ: 指の下のモザイク（実際にぼけている形）のうち、いちばん小さいものの注視に入る。何もない所は何もしない
//   1 本指でなぞる: 写真の下の切り替え（Task 12）で決める。［✋］は写真を動かす（拡大中）、［▢］は囲んだ所をすぐぼかし、
//   そのモザイクの注視に入る。最初はどの道でも ▢（写真を変えても保つ）。
//   ［＋ モザイクを足す］は見えている範囲の中央に足して注視へ
//   下は［✋｜▢］・案内 2 行（切り替えによらず同じ）・［＋ モザイクを足す］・［取り消し］［元の写真］［保存］
// 注視（selectedId がある）: 選んだモザイクだけをぼかして見せ、ほかのモザイクは外し、その外側を少し暗くする（表示だけ。
//   保存の計画は変えない）。実際にぼける形（くり抜いた凹み・「回」の形）に沿った白い線と、外枠の L 字・辺の中央の印を出し、
//   動かす・大きさを変えるはここでだけできる（外枠を変えるとくり抜きは作り直す。動かしている間はそのモザイクのぼかしを
//   外して枠だけ見せ、離すと新しい形でぼかす）。
//   タップは何もしない（ほかのモザイクを外して見せているので、写真のほとんどが「何もない所」になるため）。選んだモザイクの
//   印・中の外からのなぞりは写真を動かす（拡大していないときは何もしない）。切り替えは出さない
//   下は［◀「モザイク N / M」▶］（面積の大きい順）・案内 2 行（1 行目だけ注視の文）・［🗑 モザイクを消す］・
//   ［取り消し］［仕上がり｜元の写真］［閉じる］（いちばん下の列は、ふだんと位置と大きさをそろえる。Task 11b）。保存はふだんだけ。
//   注視の［取り消し］は動かす・大きさを変える・消すを 1 回ずつ戻し、戻した状態で注視していたモザイクを選び直す
// 2 本指: 拡大・移動。［元の写真］は押している間だけ、ぼかしの無い写真を見せる。［仕上がり］（注視だけ）は押している間だけ、
// 全部のモザイク（保存される見た目）を見せる。
// ［保存］はすぐ保存する（どこもぼかしていないときだけ確認をはさむ）。
// 操作の後はいまある絵を描いてから、ぼかした絵を後から追いつかせる（Task 8b。続けて操作したら最後の状態だけ作る）。
// 注視だけは、追いついていなければその場で作ってから描く（白い枠とぼけた所をずらさない。2026-12-09）。
import { createStage } from './stage.js';
import { createToast } from './toast.js';
import { renderPreview, renderOutput, putBlur, blurNow, blurKey, COLORS } from '../render.js';
import {
  addHide, undo, hideRects, blurBoxes, pickBox, removeBox, moveBox, moveKind, focusOrder, stepFocus, focusAfterRemove, addRectIn,
} from '../editor.js';
import { stillBlurred, faceCenterBlurred, cutRect } from '../faces.js';
import { composeBlurSteps, prepareBlur } from '../compose.js';
import { createLatest } from '../latest.js';
import { fadeAlpha, reducedMotion } from '../fade.js';
import { areaControls, hitHandle, moveArea, resizeArea, tapHitsSelection, editSlop } from '../areas.js';
import { rectContains } from '../geometry.js';
import { saveBlob, outputName } from '../save.js';
import { session, currentPhoto, openToward, commitState, planOf, isLocalHost } from './session.js';
import { EDITOR as MSG, detectionFailureMessage } from './copy.js';

const TAP_PAD = 6;         // 指の幅のぶん、四角の外側この距離（CSS ピクセル）のタップも、その四角に当たるとみなす
const IDLE_AFTER_MS = 600; // 最後の指の操作からこれだけ空いたら、人ごとのぼかした絵を先に作り始める
// なぞった範囲が縦横とも TAP_RECT 未満（CSS ピクセル）なら、なぞったのではなくタップとして扱う。
// どちらかの辺が THIN_RECT 未満の細い範囲は、何もしない（囲んだつもりの無い指のすべり）
const TAP_RECT = 24;
const THIN_RECT = 12;
// 確認を開いてからこの長さ（ミリ秒）は［消す］［保存する］を受け付けない（［保存］や × の連打で、開いた確認の
// ボタンがそのまま押されないように。以前の顔の確認シートの［閉じる］の守りと同じ長さ）
const DIALOG_GUARD_MS = 600;
// ［保存］を押してからこの長さ（ミリ秒）は、次の［保存］を受け付けない（小さい写真はすぐ保存し終わるので、連打の
// 2 回目以降で同じ写真をもう一度保存しないように）
const SAVE_GUARD_MS = 1000;
const RANGE = { color: COLORS.accent, fill: 'rgba(143, 168, 255, 0.12)' };

// handlers: { home(message), arrive(note) }（arrive: 写真を移った後。まだ選んでいない写真なら選ぶ画面、選んだ写真なら
// この画面を出す（app.js）。note は飛ばした写真の知らせの名前か null）
export function createEditor(els, handlers) {
  let original = false;   // ［元の写真］を押している間（ぼかしの無い写真を見せる。選んでいる枠も隠す）
  let finished = false;   // ［仕上がり］（注視だけ）を押している間（全部のモザイクを見せる。選んでいる枠も隠す）
  // 状態（regions）ごとの、その状態のときに注視していたモザイク（注視の［取り消し］で選び直すため。regions は取り消しでも同じもの）
  const focusAt = new WeakMap();
  // なぞっている最中のもの: { kind: 'rect', rect }（囲む）| { kind: 'move' | 'resize', id, corner, from, rect }
  let drag = null;
  let selectedId = null;  // 注視しているモザイク（ぼかしの四角）の id（editor.js の blurBoxes）。null ならふだん
  // 注視で動かす・大きさを変えるを離した後、ぼかしを約 0.2 秒かけて現れさせている間（表示だけ。2026-12-09）。
  // { id: 注視しているモザイク, t0: 現れ始めた時刻（ぼかした絵ができて、1 回描いた後。それまでは null で枠だけ） }。
  // 描くたびに続けるか決める（draw）。次の描画を頼むのは現れている間だけで、終われば null に戻して止まる
  let fade = null;
  let mode = 'draw';      // ふだんの 1 本指のなぞり: 'pan'（✋ 写真を動かす）| 'draw'（▢ 囲んでモザイクを足す）
  let busy = false;
  let saving = false;     // ［保存］を押してから、共有シート・ダウンロードが終わるまで（連打で 2 回保存しない）
  let savedAt = -Infinity; // 最後に［保存］を受け付けた時刻

  const toast = createToast(els.toast, { onChange: () => updateHelp() });

  // ぼかした絵を後から追いつかせる（最後に頼まれた状態だけ。js/latest.js）
  // 操作後の計算は MessageChannel で区切り、連続する短いタイマーの待ち時間を避ける。
  // 先読みはタイマーで進め、操作後の計算を待たせない。
  const blurTasks = new MessageChannel();
  let nextBlurTask;
  blurTasks.port1.onmessage = () => nextBlurTask();
  const blur = createLatest({
    start: function* (job) {
      const out = yield* composeBlurSteps(job.p.imageData, job.state, job.plan, job.p.k, job.p.cache, job.p.buf);
      return { p: job.p, out };
    },
    finish: (key, { p, out }) => {
      if (!p.imageData) return;   // 写真を移って手放した
      putBlur(p, key, out);
      stage.schedule();
    },
    isDone: (key) => session.current?.preview.key === key,
    defer(fn) {
      nextBlurTask = fn;
      blurTasks.port2.postMessage(null);
    },
    deferIdle: (fn) => setTimeout(fn, 0),
    now: () => performance.now(),
    // 人ごとのぼかした絵を先に作るのは、指で操作していないときだけ（操作の反応を遅らせない）
    canIdle: () => performance.now() - lastInput > IDLE_AFTER_MS,
    later: (fn) => setTimeout(fn, IDLE_AFTER_MS / 2),
  });
  let lastInput = 0;
  let firstDraw = true;   // 写真を見せ直した後の最初の描画（ぼかした絵をその場で作る）

  const stage = createStage(els.stage, {
    // 写真（いまある絵）と、選んでいる四角の枠だけを描く。ぼかした絵の計算は、描いた後（afterFrame）に回す（注視は除く）
    draw(ctx, info) {
      const photo = currentPhoto();
      if (busy || !session.current || !photo?.state) return;
      const p = session.current.preview;
      const box = selectedBox(photo);
      if (!box && selectedId !== null) selectedId = null;
      // 写真を開いた直後・この画面に来た直後（まだ絵が無い・前の写真の絵が残っている）はその場で作る。
      // そのあとは、いまある絵を描いてから追いつかせる
      if (p.key === null || firstDraw) { firstDraw = false; blurNow(p, photo.state, planOf(photo)); startWarm(photo); }
      const dragging = box && drag && drag.kind !== 'rect' && drag.id === box.id;
      const sel = original || finished || !box ? null : dragging ? drag.rect : box.rect;
      // 現れている途中: 注視のまま・同じモザイク・動かしていないときだけ続ける（新しく動かしたら、ふだんに戻ったら、
      // ［元の写真］［仕上がり］を押したら、そこで止めて、そのときの描き方にする）
      let blurAlpha = 1, fading = false;
      if (fade) {
        if (!sel || dragging || box.id !== fade.id) fade = null;
        else {
          blurNow(p, photo.state, planOf(photo));   // ぼかした絵ができてから始める（できるまでは枠だけ）
          fading = true;
          blurAlpha = fade.t0 === null ? 0 : fadeAlpha(performance.now() - fade.t0);
          if (blurAlpha >= 1) { fade = null; fading = false; }
        }
      }
      renderPreview(ctx, p, photo.state, {
        ...info, original, selected: sel,
        // 注視では、ぼかした絵がいまの状態に追いついていなければ、その場で作ってから描く（2026-12-09）。後から追いつかせると、
        // 動かす・大きさを変えるを離した直後から追いつくまで、新しい形の中に前の形のぼけた絵を重ねるので、白い枠とぼけた所が
        // ずれて、枠の中に元の写真が見える（利用者の iPhone で見えた。計算の遅い端末・モザイクの多い写真ほど長く続く）。
        // ふだんは後から追いつかせる（タップの反応を遅らせない。Task 8b）
        lazy: !sel, plan: planOf(photo),
        // 白い線は実際にぼける形に沿わせる。動かしている間は、新しい外枠でくり抜いた形（離すと計画から作り直す）
        shape: sel ? (dragging ? dragShape(photo, box, drag.rect) : box.shape) : null,
        // 注視: 選んだモザイクの形の所だけ仕上がりの絵を見せる。動かしている・大きさを変えている間は、そのモザイクのぼかしを
        // 外して枠だけ見せる（枠の中は元の写真。隠す人を見ながら合わせられるように。表示だけで計画は変えない。2026-12-09、
        // 利用者と合意）。離すと新しい形でその場でぼかす（上の lazy）
        focus: !!sel,
        clip: sel && !dragging ? box.shape : null,
        focusBlur: !dragging,
        blurAlpha,
        drag: !original && drag?.kind === 'rect' && drag.rect ? { ...RANGE, rect: drag.rect } : null,
      });
      if (fading) {
        if (fade.t0 === null) fade.t0 = performance.now();   // 絵を作る時間は数えない
        stage.schedule();
      }
      updateHelp();
      afterFrame();
    },
    slop: (start) => onSlop(start),
    dragKind: (start) => onDragStart(start),
    tap: (pt, css) => onTap(pt, css),
    drag: (start, now) => onDrag(start, now),
    dragEnd: (start, end) => onDragEnd(start, end),
    dragCancel: () => { drag = null; stage.schedule(); },
  });

  // 指が触れた・動いた時刻（その間は人ごとのぼかした絵を先に作る計算を止める）
  stage.canvas.addEventListener('pointerdown', () => { lastInput = performance.now(); }, true);
  stage.canvas.addEventListener('pointermove', () => { lastInput = performance.now(); }, true);

  // ---- ぼかした絵（後から追いつく） ----

  function blurJob(photo) {
    const p = session.current.preview;
    const plan = planOf(photo);
    return { key: blurKey(photo.state, plan), job: { p, state: photo.state, plan } };
  }

  // いまの状態の絵を頼む。もう出来ていれば true
  function requestBlur(photo) {
    const { key, job } = blurJob(photo);
    return blur.request(key, job);
  }

  // 写真を開いた後の空いている時間に、人ごと（範囲ごと）のぼかした絵を先に作っておく
  function startWarm(photo) {
    const p = session.current.preview;
    blur.idle(prepareBlur(p.imageData, photo.state, planOf(photo), p.k, p.cache));
  }

  // 描いた後にする計算: ぼかした絵を頼む（1 フレームに 1 回にまとめる）
  let afterTimer = 0;
  function afterFrame() {
    if (afterTimer) return;
    afterTimer = setTimeout(() => {
      afterTimer = 0;
      const photo = currentPhoto();
      if (busy || !session.current || !photo?.state) return;
      requestBlur(photo);
    }, 0);
  }

  // ---- 写真の下の表示 ----

  // 写真の下（設計メモの「編集画面の並び」。同じ場所に重ね、見えないものは visibility で隠す。入れ替えても写真の面の高さが
  // 変わらないように）:
  //   写真のすぐ下の段（横いっぱい）: ふだんは［✋｜▢］、注視は［◀「モザイク N / M」▶］
  //   その下: ふだんはお知らせ（出ている間）か案内 2 行、注視は案内 2 行（1 行目だけ注視の文）
  //   横いっぱいのボタン: ふだんは［＋ モザイクを足す］、注視は［🗑 モザイクを消す］
  //   いちばん下: ふだんは［取り消し］［元の写真］［保存］、注視は［取り消し］［仕上がり｜元の写真］［閉じる］（位置と大きさは同じ）
  const focused = () => selectedId !== null;
  function updateHelp() {
    const f = focused();
    const show = (el, on) => { el.classList.toggle('is-invisible', !on); };
    show(els.mode, !f);
    show(els.focus, f);
    show(els.add, !f);
    show(els.remove, f);
    show(els.toast.root, !f);
    // 案内は 2 行。注視では 1 行目だけ注視の文にする（ふだんでお知らせが出ている間は案内を隠す）
    show(els.help, f || !toast.visible());
    els.help1.textContent = f ? MSG.helpFocus : MSG.helpNormal;
    els.modePan.disabled = els.modeDraw.disabled = busy || f;
    els.modePan.setAttribute('aria-pressed', String(mode === 'pan'));
    els.modeDraw.setAttribute('aria-pressed', String(mode === 'draw'));
    els.add.disabled = busy || f;
    els.undo.disabled = busy;
    els.close.disabled = els.final.disabled = busy || !f;
    els.remove.disabled = busy || !f || finished;
    els.boxPrev.disabled = els.boxNext.disabled = busy || !f;
    // いちばん下のボタン: 右の［保存］と［閉じる］は同じ場所に重ね、見えない方は visibility で隠す。真ん中の枠は注視で
    // ［仕上がり｜元の写真］に分ける（左右のボタンと真ん中の枠の位置・大きさは変わらない）
    show(els.save, !f);
    show(els.close, f);
    els.save.disabled = busy;
    els.final.hidden = !f;
    if (!f) setFinished(false);
    els.foot.classList.toggle('is-focus', f);
    if (f) {
      const photo = currentPhoto();
      const order = photo?.state ? focusOrder(boxesOf(photo)) : [];
      const n = order.indexOf(selectedId) + 1;
      els.boxCount.textContent = n > 0 ? MSG.count(n, order.length) : '';
    }
  }

  function updateButtons() {
    els.original.disabled = busy;
    updateHelp();
  }

  function setBusy(on, text = '') {
    busy = on;
    if (on) { setOriginal(false); setFinished(false); }
    els.busy.hidden = !on;
    els.busyText.textContent = text;
    for (const b of [els.prev, els.next]) b.disabled = on;
    updateButtons();
    if (!on) updateHeader();
    stage.schedule();
  }

  function updateHeader() {
    const n = session.photos.length, i = session.index;
    els.count.textContent = `${i + 1} / ${n}`;
    // 1 枚目の「前へ」は、はじめの画面に戻るボタンにする（写真を選び直すため）
    els.prev.setAttribute('aria-label', i === 0 ? MSG.homeLabel : MSG.prevPhotoLabel);
    els.prev.disabled = false;
    els.next.disabled = i >= n - 1;
    els.next.hidden = n <= 1;
    els.count.hidden = n <= 1;
  }

  // ［元の写真］を押している間だけ、ぼかしの無い写真を見せる（なぞっている途中の囲みはやめる）
  function setOriginal(on) {
    if (on && busy) return;
    if (original === on) return;
    original = on;
    if (on) drag = null;
    els.original.setAttribute('aria-pressed', String(on));
    stage.schedule();
  }

  // ［仕上がり］（注視だけ）を押している間だけ、全部のモザイク（保存される見た目）を見せる
  function setFinished(on) {
    if (on && (busy || !focused())) return;
    if (finished === on) return;
    finished = on;
    if (on) drag = null;
    els.final.setAttribute('aria-pressed', String(on));
    els.remove.disabled = busy || !focused() || on;   // 押している間は［モザイクを消す］を効かせない
    stage.schedule();
  }

  // ---- 選んでいる四角（写真の上には枠と大きさ変更の印だけ。render.js が描く。消すのは写真の下の［ぼかしを消す］） ----

  // 写真のモザイク（くり抜いた形・顔を隠す範囲の四角も、モザイクの計画から作る。計画は状態が同じ間は作り直さない）
  const boxesOf = (photo) => blurBoxes(photo.state, planOf(photo));

  // 選んでいる四角
  function selectedBox(photo) {
    if (selectedId === null) return null;
    return boxesOf(photo).find((b) => b.id === selectedId) ?? null;
  }

  // 動かしている間の白い線の形: 離した後の種類（editor.js の moveKind。moveBox と同じ決まり）が 'moved' なら新しい外枠を
  // くり抜いた形（離すと計画から作り直す。穴の顔の範囲は離してから足す）。'added'（囲んだ範囲・顔を隠す範囲・利用者が
  // ぼかすにした人を含む・くり抜くとほとんど消える）はくり抜かないので外枠のまま
  function dragShape(photo, box, rect) {
    const plan = planOf(photo);
    if (moveKind(photo.state, box, rect, plan) !== 'moved') return [rect];
    return cutRect(rect, (plan?.cutters ?? []).flatMap((k) => k.shape)).pieces;
  }

  function screenRectOf(rect) {
    const a = stage.toCss(rect.x, rect.y);
    const b = stage.toCss(rect.x + rect.w, rect.y + rect.h);
    return a && b ? { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y } : null;
  }

  // 選んでいる四角の画面上の操作の置き場所（js/areas.js）。選んでいない・画面の外・［元の写真］の間は null
  function controlsNow(rect) {
    if (!rect || original) return null;
    const { w, h } = stage.size();
    const s = screenRectOf(rect);
    if (!s || s.x + s.w < 0 || s.x > w || s.y + s.h < 0 || s.y > h) return null;
    return areaControls(s);
  }

  // 注視するモザイクを変える（null でふだんに戻る）。
  // reveal: 拡大中に見えていない所なら、そのモザイクが見えるように写真を動かす（◀▶ で移ったとき・消した後・取り消しの後）
  // zoom: 外枠が写真の面の幅の 1/4 より狭ければ約 1/4 まで拡大してその真ん中へ（2026-12-09。タップで注視に入ったとき・
  // ◀▶ で移ったとき・消した後に次へ移ったとき。stage.focus）。拡大しないときは reveal のとおり
  // なぞっている途中の指があれば、そのなぞりはやめる（◀▶・閉じる・消す・写真を移るを、指を残したまま押したとき。離した
  // ときに前のモザイクを動かさない。最終レビュー M2）
  function select(id, { reveal = false, zoom = false } = {}) {
    drag = null;
    selectedId = id;
    fade = null;
    if (id !== null) {
      toast.hide();
      if (reveal || zoom) {
        const box = selectedBox(currentPhoto());
        if (box) { if (zoom) stage.focus(box.rect, reveal); else stage.reveal(box.rect); }
      }
    }
    updateHelp();
    stage.schedule();
  }

  // ---- 操作 ----

  // 状態を差し替える。変わらなければ false
  function apply(next) {
    const photo = currentPhoto();
    if (next === photo.state) return false;
    focusAt.set(photo.state.regions, selectedId);
    fade = null;   // 取り消し・消す・動かすで状態が変わる: 現れ方は止めて、そのときの描き方にする
    toast.dismissSticky();
    commitState(photo, next);
    stage.schedule();
    return true;
  }

  // タップ: ふだんは、指の下のモザイクのうちいちばん小さいものの注視に入る（何もない所は何もしない）。
  // 注視の間は、選んだモザイクの外（形の外で、印の押せる範囲の外）のタップでふだんに戻る（2026-12-09、利用者と合意）。
  // 中・印のタップは何もしない。外に見えていないほかのモザイクがあっても、そのモザイクには移らない（見えない所で
  // 切り替わると迷うため）。なぞり（写真を動かす）は stage がタップと分ける
  function onTap(pt, css) {
    if (busy || original) return;
    if (focused()) {
      if (finished) return;
      const box = selectedBox(currentPhoto());
      if (box && !tapHitsSelection(box.shape, controlsNow(box.rect), pt, css, stage.radius(TAP_PAD))) select(null);
      return;
    }
    const id = pickBox(boxesOf(currentPhoto()), pt.x, pt.y, { pad: stage.radius(TAP_PAD) });
    if (id !== null) select(id, { zoom: true });
  }

  // 注視で選んだモザイクのどこから始めた指か: 大きさ変更の印（四隅・辺の中央の押せる範囲）なら { kind: 'resize', corner }、
  // 実際の形（shape。くり抜いた穴の中は入らない）の中なら { kind: 'move' }、それ以外は null
  function editTarget(box, start) {
    const ctrl = controlsNow(box.rect);
    const hit = ctrl && hitHandle(ctrl, start.css);
    if (hit) return { kind: 'resize', corner: hit };
    if (box.shape.some((s) => rectContains(s, start.img.x, start.img.y))) return { kind: 'move' };
    return null;
  }

  // 指がドラッグになるまでの距離（stage → gestures.js）。注視で選んだモザイクの印・形の中から始めた指は、拡大の倍率で
  // 短くする（js/areas.js の editSlop。拡大して少しだけ動かせるように。2026-12-09）。ほかは決まりのまま（undefined）
  function onSlop(start) {
    if (busy || original || finished) return undefined;
    const box = selectedBox(currentPhoto());
    return box && editTarget(box, start) ? editSlop(stage.level()) : undefined;
  }

  // なぞり始め: 注視の間は、選んだモザイクの大きさ変更の印（四隅・辺の中央の押せる範囲）からなら大きさの変更、モザイクの
  // 実際の形（shape。くり抜いた穴の中は入らない。Task 12c）の中からなら移動、それ以外は写真を動かす（拡大していないときは動かない。ほかのモザイクを外して見せているので、新しく囲ませない）。
  // ふだんは切り替えで決める: ✋ は写真を動かす、▢ は新しく囲む（Task 12）
  function onDragStart(start) {
    if (busy) return 'none';
    if (original || finished) return 'pan';
    toast.hide();
    fade = null;
    const box = selectedBox(currentPhoto());
    if (box) {
      const t = editTarget(box, start);
      if (!t) return 'pan';
      drag = { kind: t.kind, id: box.id, corner: t.corner, from: box.rect, rect: box.rect };
      return 'edit';
    }
    if (mode === 'pan') return 'pan';
    drag = { kind: 'rect', rect: null };
    return 'edit';
  }

  function onDrag(start, now) {
    if (!drag) return;
    const { w: W, h: H } = stage.imageSize();
    const dx = now.img.x - start.img.x, dy = now.img.y - start.img.y;
    if (drag.kind === 'rect') drag.rect = stage.rectOf(start.img, now.img);
    else if (drag.kind === 'move') drag.rect = moveArea(drag.from, dx, dy, W, H);
    else drag.rect = resizeArea(drag.from, drag.corner, dx, dy, W, H, stage.radius(TAP_RECT));
    stage.schedule();
  }

  function onDragEnd(start, end) {
    const d = drag;
    drag = null;
    if (!d || busy || original || finished) { stage.schedule(); return; }
    // 動かしている間に注視するモザイクが変わった（取り消しなど）なら、そのなぞりは捨てる（最終レビュー M2）
    if (d.kind !== 'rect' && d.id !== selectedId) { stage.schedule(); return; }
    if (d.kind === 'rect') { onRect(stage.rectOf(start.img, end.img), start); return; }
    // 移動・大きさの変更は 1 回の操作として履歴に積む（取り消しで戻る）。印の近くのタップで指が少しずれたときは、
    // ドラッグになる前（onSlop の距離）にタップとして扱う。ドラッグになって白い枠が動いたら、離した所でそのまま決める
    // （2026-12-09。以前は離したときに 12px 未満ならタップとして捨てていたので、拡大して少し動かすと白い枠もぼけた所も
    // 戻っていた）
    // 自動の四角・顔を隠す範囲を動かしたら、新しい形の囲んだ範囲（id は nextId − 1）を選んだままにする
    const photo = currentPhoto();
    const before = photo.state;
    if (apply(moveBox(before, d.id, d.rect, planOf(photo))) && photo.state.nextId !== before.nextId) select(photo.state.nextId - 1);
    // 離したら、ぼかしを約 0.2 秒かけて現れさせる（動かしている間は外していた。表示だけ）。「動きを減らす」ならすぐぼかす
    if (focused() && !reducedMotion()) fade = { id: selectedId, t0: null };
    stage.schedule();
  }

  // なぞり終わった。小さすぎればタップとして扱い、細すぎれば何もしない。それ以外はすぐぼかして、その四角を選ぶ
  function onRect(rect, start) {
    const k = stage.radius(1);   // CSS 1 ピクセルが写真の何ピクセルか
    const cw = rect.w / k, ch = rect.h / k;
    if (cw < TAP_RECT && ch < TAP_RECT) { onTap(start.img, start.css); return; }
    if (cw < THIN_RECT || ch < THIN_RECT) { stage.schedule(); return; }
    const photo = currentPhoto();
    const id = photo.state.nextId;
    if (apply(addHide(photo.state, rect))) select(id);
    stage.schedule();
  }

  // ［＋ モザイクを足す］: 見えている範囲（拡大中はその所）の中央に、人 1 人くらいの縦長のモザイクを足して注視へ
  // （editor.js の addRectIn。取り消し 1 回で戻る）
  function onAdd() {
    if (busy || original || focused()) return;
    const photo = currentPhoto();
    const vis = stage.visibleRect();
    if (!photo?.state || !vis) return;
    const id = photo.state.nextId;
    if (apply(addHide(photo.state, addRectIn(vis)))) select(id);
  }

  // アプリ内の確認（window.confirm は使わない）。text と［やめる］［ok］を出し、ok なら run を呼ぶ。
  // danger: ok を「消す」の警告の色にする（ぼかしを消すとき。警告の色はこのボタンにだけ使う）。開いた直後
  // （DIALOG_GUARD_MS）の ok は受け付けない。
  // light: 写真を暗くしすぎず、確認を画面の下に出す（ぼかしを消すとき、どの四角を消すのかを写真の上で見えたままにする。
  // fix round 1 M-5・fix round 2）
  function ask(text, okLabel, run, { danger = false, light = false } = {}) {
    els.dialog.text.textContent = text;
    els.dialog.ok.textContent = okLabel;
    els.dialog.cancel.textContent = MSG.cancel;
    els.dialog.ok.classList.toggle('dialog-btn-danger', danger);
    els.dialog.ok.classList.toggle('dialog-btn-primary', !danger);
    els.dialog.root.classList.toggle('dialog-backdrop-light', light);
    els.dialog.root.hidden = false;
    const openedAt = performance.now();
    els.dialog.ok.onclick = () => {
      if (performance.now() - openedAt < DIALOG_GUARD_MS) return;
      closeDialog();
      run();
    };
    els.dialog.cancel.focus({ preventScroll: true });
  }

  function closeDialog() {
    els.dialog.root.hidden = true;
    els.dialog.ok.onclick = null;
  }

  // ［モザイクを消す］→ アプリ内の確認 → 消す（取り消しで戻せる）。確認の間も、選んでいる四角の枠は写真の上に見えたまま。
  // 消した後は次のモザイクの注視に移る（editor.js の focusAfterRemove）: 消したモザイクの形（顔を隠す範囲はその顔の中心）の
  // 2 割以上に、ほかのモザイクがまだかかってぼけたままなら、そのモザイクを注視する（fix round 1 M-1。端に隣のモザイクが
  // かかるだけでは移らない。fix round 2 N-2。知らせの文は出さない。白い線で囲むので見れば分かる。設計メモの「編集画面の
  // 並び」）。残っていなければ並びの次。0 個になったらふだんに戻る
  function askRemove(id) {
    if (busy || original || id === null) return;
    const photo = currentPhoto();
    if (!boxesOf(photo).some((b) => b.id === id)) return;
    // なぞっている途中の指があればやめる（確認の間に離して、消すモザイクが別の id にならないように。最終レビュー M2）
    drag = null;
    stage.schedule();
    ask(MSG.areaAsk, MSG.areaOk, () => {
      if (currentPhoto() !== photo || busy) return;
      const before = boxesOf(photo);
      const box = before.find((b) => b.id === id);
      if (!box) return;
      // 見る所: 消したモザイクが実際にぼけていた形（Task 12。くり抜いたかけら・穴の顔の範囲）、顔を隠す範囲はその顔の枠
      const plan0 = planOf(photo);
      const rects = box.kind === 'face' ? [plan0.faces[box.faceIndex].rect] : box.shape;
      if (!apply(removeBox(photo.state, id, plan0))) return;
      toast.hide();
      // 顔を隠す範囲を消したときは、その顔の中心がまだぼけているときだけ（fix round 3）
      const plan1 = planOf(photo);
      const still = box.kind === 'face' ? faceCenterBlurred(plan1, rects[0]) : stillBlurred(plan1, rects);
      const next = focusAfterRemove(before, id, boxesOf(photo), still ? rects : null);
      if (!next) { select(null); return; }
      select(next.id, { zoom: true, reveal: true });
    }, { danger: true, light: true });
  }

  async function share(blob, name) {
    try {
      const r = await saveBlob(blob, name);
      if (r !== 'cancelled') toast.show(MSG.saved);
    } catch (e) {
      // 書き出しに時間がかかり、共有シートを開ける時間（ボタンを押した直後だけ）を過ぎた場合など。
      // 作った画像を持ったまま、もう一度押してもらう
      console.warn('共有シートを開けませんでした', e);
      toast.show(MSG.retry, { icon: 'info', keep: true, action: { label: MSG.retryOk, run: () => shareAgain(blob, name) } });
    }
  }

  async function shareAgain(blob, name) {
    if (saving) return;
    saving = true;
    try {
      const r = await saveBlob(blob, name);
      if (r !== 'cancelled') toast.show(MSG.saved);
    } catch (e) {
      console.warn('保存に失敗しました', e);
      toast.show(MSG.saveFailed, { icon: 'info', ms: 5000 });
    } finally {
      saving = false;
    }
  }

  async function doSave() {
    const photo = currentPhoto();
    const name = outputName(photo.name);
    saving = true;
    savedAt = performance.now();
    setBusy(true, MSG.saving);
    let blob;
    try {
      // 「保存の準備をしています」を画面に出してから重い処理（原本の大きさでぼかす。12MP で数秒）に入る。
      // 次のフレームの描画の後まで待つ（requestAnimationFrame の中は描画の前なので、さらに setTimeout で 1 回待つ。
      // 最終レビュー I3）
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
      if (currentPhoto() !== photo || !session.current) throw new Error('保存の準備中に写真が変わった');
      blob = await renderOutput(session.current.canvas, photo.state, planOf(photo));
    } catch (e) {
      console.warn('書き出しに失敗しました', e);
      setBusy(false);
      saving = false;
      toast.show(MSG.saveFailed, { icon: 'info', ms: 5000 });
      return;
    }
    setBusy(false);
    try {
      await share(blob, name);
    } finally {
      saving = false;
    }
  }

  // ［保存］はすぐ保存する。ぼかす範囲が 1 つも無い（保存する画像がどこもぼけない）ときは、アプリ内の確認を 1 回はさむ
  // （検出に失敗した写真や全部の四角を消した写真を、気づかずに「…_ぼかし.jpg」として保存しないため。最終レビュー I1）。
  // 保存の途中（共有シートが閉じるまで）の連打は受け付けない
  function onSaveClick() {
    // 保存はふだんの画面からだけ（保存される写真が見えている所で保存する。Task 10）
    if (busy || saving || focused() || performance.now() - savedAt < SAVE_GUARD_MS) return;
    toast.dismissSticky();
    setOriginal(false);
    const photo = currentPhoto();
    if (!photo?.state || !session.current) return;
    if (noBlur(photo)) {
      ask(MSG.noBlurAsk, MSG.noBlurOk, () => { if (currentPhoto() === photo && !busy && !saving) doSave(); });
      return;
    }
    doSave();
  }

  // 保存する画像にぼかす範囲が 1 つも無いか（表示・保存と同じ範囲の一覧で数える）
  function noBlur(photo) {
    const plan = planOf(photo);
    return (plan ? plan.hide : hideRects(photo.state)).length === 0;
  }

  // 写真を移る（session.js の openToward。開けない写真は飛ばす）。移った先は app.js が決める: まだ選んでいない写真は
  // 選ぶ画面、選んだ写真はこの画面のふだん（写真ごとに残す人を選ぶ。2026-12-09）
  async function go(target) {
    const n = session.photos.length;
    if (busy || target < 0 || target >= n) return;
    toast.hide();
    drag = null;
    select(null);   // 注視の間に写真を変えたら、ふだんに戻る
    blur.reset();
    closeDialog();
    const r = await openToward(target, session.index, (on, kind) => setBusy(on, on ? MSG[kind] : ''));
    if (!r) { handlers.home(MSG.unreadable); return; }
    if (r.stale) return;   // さらに別の写真を開いた（古い結果）
    handlers.arrive(r.note);
  }

  // 1 枚目の［＜］: はじめの画面に戻る。編集していれば、アプリ内の確認をはさむ（window.confirm は使わない。最終レビュー M12）。
  // 選ぶ画面の 1 枚目の［＜］も同じ（app.js）
  function askHome() {
    if (busy) return;
    const edited = session.photos.some((p) => p.state && p.state.past.length > 0);
    if (!edited) handlers.home();
    else ask(MSG.homeAsk, MSG.homeOk, () => { if (!busy) handlers.home(); });
  }

  function showPhoto() {
    const photo = currentPhoto();
    const { canvas } = session.current;
    blur.reset();
    lastInput = -Infinity;
    firstDraw = true;
    select(null);
    setOriginal(false);
    setFinished(false);
    stage.setImage(canvas.width, canvas.height);
    updateHeader();
    updateButtons();
    // はじめの写真で人が見つからなかった・検出に失敗したときは、自分で囲む案内（選ぶ画面を出さずに来た。最終レビュー I2）
    const failed = detectionFailureMessage(photo.failed, photo.id === session.entryId);
    if (failed) toast.show(failed, { icon: 'info', keep: true });
  }

  function reset() {
    toast.hide();
    closeDialog();
    drag = null;
    selectedId = null;
    fade = null;
    blur.reset();
    setOriginal(false);
    setFinished(false);
  }

  els.prev.addEventListener('click', () => {
    if (busy) return;
    if (session.index > 0) go(session.index - 1);
    else askHome();
  });
  els.next.addEventListener('click', () => go(session.index + 1));
  // ［取り消し］: ふだんも注視も。注視では、戻した状態のときに注視していたモザイクを選び直す（動かした自動のモザイクは
  // 戻すと元の id に戻る。消したモザイクは戻ってきたものを選ぶ）。それが無ければ今のまま、今のも無ければふだんに戻る
  els.undo.addEventListener('click', () => {
    if (busy || original || finished) return;
    const photo = currentPhoto();
    const was = focused();
    if (!apply(undo(photo.state))) return;
    if (!was) return;
    const want = focusAt.get(photo.state.regions);
    const ids = new Set(boxesOf(photo).map((b) => b.id));
    select(want != null && ids.has(want) ? want : ids.has(selectedId) ? selectedId : null, { reveal: true });
  });
  // ［元の写真］・［仕上がり］: 押している間だけ（指・マウスを離す・外れる・取り消される・キーを離すまで）
  function holdButton(el, set) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      set(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) el.addEventListener(type, () => set(false));
    el.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(true); } });
    el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); });
    // 長押しでメニュー（iOS の吹き出し・Android の右クリック相当）を出さない
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  holdButton(els.original, setOriginal);
  holdButton(els.final, setFinished);
  els.save.addEventListener('click', onSaveClick);
  // ［モザイクを消す］（注視の間だけ。fix round 2・Task 10）・［＋ モザイクを足す］（ふだんだけ）
  els.remove.addEventListener('click', () => { if (focused() && !busy && !original && !finished) askRemove(selectedId); });
  els.add.addEventListener('click', onAdd);
  // 注視の［◀］［▶］（面積の大きい順。端は反対の端に回る）・［閉じる］（ふだんに戻る）
  const step = (dir) => {
    if (busy || !focused()) return;
    select(stepFocus(boxesOf(currentPhoto()), selectedId, dir), { zoom: true, reveal: true });
  };
  els.boxPrev.addEventListener('click', () => step(-1));
  els.boxNext.addEventListener('click', () => step(1));
  els.close.addEventListener('click', () => { if (!busy) select(null); });
  // ふだんの 1 本指の切り替え（Task 12）。なぞっている途中の囲みはやめる
  const setMode = (m) => {
    if (busy || focused() || mode === m) return;
    mode = m;
    drag = null;
    updateHelp();
    stage.schedule();
  };
  els.modePan.addEventListener('click', () => setMode('pan'));
  els.modeDraw.addEventListener('click', () => setMode('draw'));
  els.dialog.cancel.addEventListener('click', closeDialog);

  return {
    stage,
    // 新しい写真の組を選んだ: 1 本指の切り替えは、どの道でも毎回 ▢ で始める（写真を移っても保つ）
    begin() { mode = 'draw'; },
    // 表示中の写真（session.current に読み込み済み）のふだんを見せる。note: 飛ばした写真の知らせの名前（copy.js の EDITOR）
    show(note = null) {
      reset();
      showPhoto();
      if (note) toast.show(MSG[note], { icon: 'info', ms: 5000 });
    },
    askHome,
    leave() { reset(); },
    // テスト・通し確認用（手元のサーバーのときだけ app.js が window.__mosaic に出す）: ぼかした絵が追いついているか・
    // 選んでいる四角・［元の写真］を見せているか
    ...(isLocalHost ? {
      blurReady: () => {
        const photo = currentPhoto();
        return !!(photo?.state && session.current && session.current.preview.key === blurKey(photo.state, planOf(photo)));
      },
      selectedId: () => selectedId,
      fading: () => fade !== null,
      showingOriginal: () => original,
      showingFinished: () => finished,
      // ふだんの 1 本指の切り替え（'pan' | 'draw'）と、拡大の倍率
      mode: () => mode,
      zoom: () => stage.level(),
      // 選んでいる四角の大きさ変更の印（画面の client 座標。押せる範囲も）。選んでいなければ null
      controls: () => {
        const box = selectedBox(currentPhoto());
        const c = box && controlsNow(box.rect);
        if (!c) return null;
        const r = stage.canvas.getBoundingClientRect();
        const mv = (k) => ({ ...k, x: k.x + r.left, y: k.y + r.top, hit: { x0: k.hit.x0 + r.left, y0: k.hit.y0 + r.top, x1: k.hit.x1 + r.left, y1: k.hit.y1 + r.top } });
        return { corners: c.corners.map(mv), edges: c.edges.map(mv) };
      },
    } : {}),
  };
}
