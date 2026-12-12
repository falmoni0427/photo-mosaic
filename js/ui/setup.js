// 「モザイクをかけない人を選ぶ画面」（チームの色の画面。Task 11b。設計メモの同じ名前の節）。
// 写真はぼかさずに出し、残す人（タップした人と、同じユニフォームと判定された人）を明るく、ほかを少し暗くする
// （注視の画面と同じ暗さ。枠・点線・チェックの印は出さない）。
// タップ: 押した所の服から色を取り（candidates.js の pickAtTap）、その人を残す。色がすでに選んだ色に似ていなければ
// 手がかりの色に足す。目印が無ければ人の四角から取る今までの道（makePick）。明るい人をもう一度タップすると外す
// （モザイクがかかる。色で明るくなった人も。外した人は色で戻らない。タップした人を外すと、その人が足した色も消える）。上限なし。
// 残す・外すは同じ人の枠のまとまりごと。計算は teamcolor.js の setupTap。色は次回に引き継がず、毎回タップから始める。
// ［モザイクを確認］で、明るい人を残す形のまま編集画面へ（候補の画面はなくした）。2 本指で拡大・移動。
// 写真ごとに出す（設計メモの「写真ごとに残す人を選ぶ」）。上の［＜］［＞］で移る前の選び方は、その写真の下書きにする。
import { createStage } from './stage.js';
import { createToast } from './toast.js';
import { renderSetup } from '../render.js';
import { smallestAt } from '../viewport.js';
import { makePick } from '../classify.js';
import { litIds, setupTap, emptySelection } from '../teamcolor.js';
import { pickAtTap } from '../candidates.js';
import { keptPeopleCount } from '../editor.js';
import { scaleRect } from '../geometry.js';
import { session, currentPhoto, openToward, setupSelection, keepDraft } from './session.js';
import { EDITOR } from './copy.js';

const HINT_MS = 3500;

// handlers: { confirm({ sel, pickedIds }), arrive(note), home(message), askHome() }
//   confirm: ［モザイクを確認］。sel: 選び方、pickedIds: 明るい人（残す人）
//   arrive・home・askHome: 写真を移った後・どの写真も開けない・1 枚目の［＜］（編集画面と同じ。app.js）
export function createSetup(els, handlers) {
  let sel = emptySelection();
  let start = sel;   // 画面を開いたときの選び方（何もタップせずに離れたら下書きにしない）
  let lit = new Set();
  let busy = false;

  const stage = createStage(els.stage, {
    draw(ctx, info) {
      const photo = currentPhoto();
      if (!session.current || !photo?.state) return;
      renderSetup(ctx, session.current.preview, photo.state, { ...info, lit });
    },
    dragKind: () => 'pan',
    tap: (pt) => onTap(pt),
  });

  // お知らせは編集画面と同じ部品・見た目（写真の下。出ている間は人数と入れ替わり、数秒で戻る）
  const toast = createToast(els.toast, {
    onChange: (on) => els.status.classList.toggle('is-invisible', on),
  });
  function hint(text) {
    toast.show(text, { icon: 'info', ms: HINT_MS });
  }

  function update() {
    const photo = currentPhoto();
    const regions = photo?.state?.regions ?? [];
    lit = litIds(regions, photo?.height, sel);
    // 人数は編集画面と同じく、同じ人の重なった枠を 1 人と数える
    const view = { regions: regions.map((r) => (r.kind === 'person' ? { ...r, hide: !lit.has(r.id) } : r)) };
    els.status.textContent = lit.size ? `${keptPeopleCount(view)}人` : '';
    stage.schedule();
  }

  function onTap(pt) {
    const photo = currentPhoto();
    const preview = session.current?.preview;
    if (busy || !photo?.state || !preview) return;
    toast.hide();
    const regions = photo.state.regions;
    const scene = photo.scene ?? emptyScene();
    const r = setupTap(regions, photo.height, sel, pt.x, pt.y, {
      pickAt: () => pickAtTap(regions, preview.imageData, preview.k, scene, pt.x, pt.y),
      pickInBox: (i) => makePick(preview.imageData, scaleRect(regions[i].rect, preview.k), pt.x * preview.k, pt.y * preview.k, regions[i], scene),
    });
    if (r.result === 'noperson') {
      hint(smallestAt(regions, pt.x, pt.y, (q) => q.kind === 'person') ? MSG.far : MSG.noPerson);
      return;
    }
    sel = r.sel;
    update();
  }

  // 上の［＜］「n / N」［＞］（編集画面の updateHeader と同じ決まり）
  function updateHeader() {
    const n = session.photos.length, i = session.index;
    els.count.textContent = `${i + 1} / ${n}`;
    els.prev.setAttribute('aria-label', i === 0 ? EDITOR.homeLabel : EDITOR.prevPhotoLabel);
    els.prev.disabled = busy;
    els.next.disabled = busy || i >= n - 1;
    els.next.hidden = n <= 1;
    els.count.hidden = n <= 1;
    els.confirm.disabled = busy;
  }

  function setBusy(on, text = '') {
    busy = on;
    els.busy.hidden = !on;
    els.busyText.textContent = text;
    updateHeader();
  }

  // 写真を移る。いまの選び方はこの写真の下書きにする（選んだ写真にはしない。次に初めて開く写真の色にもする）
  async function go(target) {
    if (busy || target < 0 || target >= session.photos.length) return;
    toast.hide();
    keepDraft(currentPhoto(), sel, start);
    const r = await openToward(target, session.index, (on, kind) => setBusy(on, on ? EDITOR[kind] : ''));
    if (!r) { handlers.home(EDITOR.unreadable); return; }
    if (r.stale) return;
    handlers.arrive(r.note);
  }

  els.prev.addEventListener('click', () => {
    if (busy) return;
    if (session.index > 0) go(session.index - 1);
    else handlers.askHome();
  });
  els.next.addEventListener('click', () => go(session.index + 1));
  // 誰も明るくなければ、チームの色なし（全員モザイク）で編集画面へ進む
  els.confirm.addEventListener('click', () => {
    if (busy) return;
    handlers.confirm({ sel, pickedIds: [...lit] });
  });

  return {
    stage,
    // 表示中の写真の選ぶ画面を出す。下書きがあれば下書きから、無ければ最後に確認した（または下書きで離れた）選び方の色だけを
    // 入れて始める（その回の中だけ。色は次回に引き継がない。Task 11b fix round 1）。note: 飛ばした写真の知らせの名前
    show(note = null) {
      sel = start = setupSelection(currentPhoto());
      setBusy(false);
      toast.hide();
      const { canvas } = session.current;
      stage.setImage(canvas.width, canvas.height);
      update();
      if (note) toast.show(EDITOR[note], { icon: 'info', ms: 5000 });
    },
    leave() {
      setBusy(false);
      toast.hide();
    },
    // テスト・通し確認用（main.js の window.__mosaic）: 明るい人の id
    litIds: () => [...lit],
  };
}

// 文言（今までのもの。肌・床を押したときの知らせは足していない。その人は残すので、明るくなることで分かる）
const MSG = {
  noPerson: 'モザイクをかけない人をタップしてください。',   // 見出しに合わせた（Task 11b fix round 1）
  far: '遠くの人は選べません。手前の選手をタップしてください。',
};

// 写真全体の色相が無いとき（検出に失敗した写真など）。目印の「よくある色」の確かめを素通りさせる
function emptyScene() {
  const z = new Array(36).fill(0);
  return { bright: z, dark: z, vivid: z };
}
