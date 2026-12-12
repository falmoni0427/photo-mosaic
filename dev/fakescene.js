// スモークテスト（tools/smoke.mjs）用の合成の人。アプリの js/ui/session.js が、手元のサーバー（localhost・127.0.0.1）で
// ?fakepeople=… を付けて開いたときだけ読み込む（公開した URL では読み込まない。最終レビュー M5）。
//   fakepeople=1:       検出の代わりに固定の 2 人（ぼかさない 1・ぼかす 1）を入れる。絵は描かない
//   fakepeople=team:    床色の上に 5 人を描いて人として入れ、設定画面から通す
//   fakepeople=teamlater: 1 枚目は人がいない写真（描かない）、2 枚目からは team と同じ（最終レビュー I2 の流れの確認用）
//   fakepeople=overlap: 後ろの人と重なる子 2 人を描き、人と顔（描いた顔の位置）を入れる（Task 6e）。チームの色は
//                       手前の 1 人目の子から取ったものにして、設定画面を通さずに編集画面へ（顔の守り・× で直す流れ・
//                       × の後の重なりのお知らせの確認用）
//   fakepeople=gone:    ぼかさない子（手前）に大部分が重なる相手（ぼかす）と、頭の横から見える顔を入れる。相手の
//                       モザイクは 2 割未満で作らず、顔だけの小さなモザイクになる（2026-12-09 の顔だけのモザイクの枠の確認用）。
//                       設定画面を通さずに編集画面へ
// 色は合成の値（実在のチームの色ではない）。人の名前には色の名前を使わず、「チームの色 A」「別の色の服」と呼ぶ
import { createState } from '../js/editor.js';
import { workImageOf, describeFaces } from '../js/detector.js';
import { describePeople } from '../js/people.js';
import { scaleRect } from '../js/geometry.js';
import { makePick } from '../js/classify.js';
import { stateFromDets } from '../js/teamcolor.js';
import { FAKE_COLORS as C } from './fakecolors.js';

const FLOOR = C.floor, SKIN = C.skin, LEGS = C.legs, TEAM_A = C.teamA, DARK = C.dark, BLACK = C.black;
const LIGHT = C.light, WHITE = C.white, OTHER_1 = C.other1, OTHER_2 = C.other2;

function fakePeople(w, h) {
  const p = (x, decision) => ({
    rect: { x: w * x, y: h * 0.15, w: w * 0.2, h: h * 0.7 },
    decision, teamScore: null, torsoSig: null, bodySig: null, small: false,
  });
  return createState([p(0.15, 'keep'), p(0.6, 'hide')]);
}

// fakepeople=team の 5 人: チームの色 A＋黒・チームの色 A（白の袖）・黒・別の色の服 1・別の色の服 2
// （左端の x は 4%・23%・42%・61%・80%、幅 14%。tools/smoke.mjs のタップの位置と合わせる）
const FAKE_TEAM = [
  { x: 0.04, top: TEAM_A, bottom: DARK, sleeves: null },
  { x: 0.23, top: TEAM_A, bottom: TEAM_A, sleeves: LIGHT },
  { x: 0.42, top: BLACK, bottom: BLACK, sleeves: null },
  { x: 0.61, top: OTHER_1, bottom: OTHER_1, sleeves: null },
  { x: 0.80, top: OTHER_2, bottom: OTHER_2, sleeves: null },
];
const teamRects = (w, h) => FAKE_TEAM.map((f) => ({ x: w * f.x, y: h * 0.15, w: w * 0.14, h: h * 0.7 }));

// fakepeople=overlap: 奥から順に 別の色の服 1 の人（後ろ。四角が手前の 1 人目の子の顔にかかる）・チームの色 A＋黒の子
// （手前）・別の色の服 2 の人（後ろ。四角が白の子の顔の付近をすべて覆う）・白の子（手前）。
// 顔は描いた肌の四角（幅の中央 40%、高さの上 15%）
const FAKE_OVERLAP = [
  { x: 0.15, y: 0.02, w: 0.25, h: 0.40, top: OTHER_1, bottom: OTHER_1, sleeves: null },
  { x: 0.10, y: 0.33, w: 0.20, h: 0.62, top: TEAM_A, bottom: DARK, sleeves: null },
  { x: 0.58, y: 0.12, w: 0.30, h: 0.83, top: OTHER_2, bottom: OTHER_2, sleeves: null },
  { x: 0.60, y: 0.35, w: 0.18, h: 0.60, top: WHITE, bottom: WHITE, sleeves: null },
];
const figRect = (f, W, H) => ({ x: W * f.x, y: H * f.y, w: W * f.w, h: H * f.h });
const figFace = (r) => ({ x: r.x + r.w * 0.3, y: r.y, w: r.w * 0.4, h: r.h * 0.15 });
const overlapRects = (W, H) => FAKE_OVERLAP.map((f) => figRect(f, W, H));

function paintFigures(canvas, figs, rects) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const rgb = (c) => `rgb(${c.join(',')})`;
  g.fillStyle = rgb(FLOOR);
  g.fillRect(0, 0, W, H);
  rects.forEach((r, i) => {
    const f = figs[i];
    g.fillStyle = rgb(SKIN);
    g.fillRect(r.x + r.w * 0.3, r.y, r.w * 0.4, r.h * 0.15);
    g.fillStyle = rgb(f.top);
    g.fillRect(r.x, r.y + r.h * 0.15, r.w, r.h * 0.25);
    g.fillStyle = rgb(f.bottom);
    g.fillRect(r.x, r.y + r.h * 0.4, r.w, r.h * 0.2);
    if (f.sleeves) {
      g.fillStyle = rgb(f.sleeves);
      g.fillRect(r.x, r.y + r.h * 0.15, r.w * 0.2, r.h * 0.45);
      g.fillRect(r.x + r.w * 0.8, r.y + r.h * 0.15, r.w * 0.2, r.h * 0.45);
    }
    g.fillStyle = rgb(LEGS);
    g.fillRect(r.x + r.w * 0.15, r.y + r.h * 0.6, r.w * 0.7, r.h * 0.4);
  });
}

// fakepeople=gone: 手前の子と、大部分が重なる相手。相手は頭の横から見える顔だけを描く。
const GONE_KID = { x: 0.35, y: 0.10, w: 0.30, h: 0.80, top: TEAM_A, bottom: WHITE, sleeves: null };
const GONE_OPP = { x: 0.35, y: 0.25, w: 0.25, h: 0.55 };
const goneFace = (r) => ({ x: r.x + r.w * 0.08, y: r.y, w: r.w * 0.2, h: r.h * 0.1 });

function paintGone(canvas) {
  const W = canvas.width, H = canvas.height;
  paintFigures(canvas, [GONE_KID], [figRect(GONE_KID, W, H)]);
  const f = goneFace(figRect(GONE_OPP, W, H));
  const g = canvas.getContext('2d');
  g.fillStyle = `rgb(${SKIN.join(',')})`;
  g.fillRect(f.x, f.y, f.w, f.h);
}

function goneScene(W, H) {
  const p = (r, decision) => ({ rect: r, decision, teamScore: null, torsoSig: null, bodySig: null, small: false });
  const kid = figRect(GONE_KID, W, H);
  const opp = figRect(GONE_OPP, W, H);
  const face = (rect) => ({ rect, score: 1, mark: null, torsoSig: null, vivid: 0 });
  return {
    state: createState([p(kid, 'keep'), p(opp, 'hide')]),
    // 色の特徴の無い顔（顔の下の色は分からない）。子の頭の位置に顔が 2 つあるので、相手の顔を子の本人とみなさない
    faces: [face(goneFace(opp)), face(figFace(kid))],
  };
}

// fakepeople=teamlater: 1 枚目（index 0）は人がいない写真、2 枚目からは team と同じ
const asTeam = (kind, index) => kind === 'team' || (kind === 'teamlater' && index > 0);

// 読み込んだ写真の canvas に合成の人を描く（fakepeople=team・teamlater・overlap。ほかは何もしない）。index は写真の番号
export function paintScene(kind, canvas, index = 0) {
  if (asTeam(kind, index)) paintFigures(canvas, FAKE_TEAM, teamRects(canvas.width, canvas.height));
  if (kind === 'overlap') paintFigures(canvas, FAKE_OVERLAP, overlapRects(canvas.width, canvas.height));
  if (kind === 'gone') paintGone(canvas);
}

// 検出の代わり。team はその回のチームの色。戻り値 { state, scene, workScale, faces, team }
// （scene・workScale・faces は無ければ undefined。team は overlap でチームの色が未設定のときに使う色）
export function analyzeScene(kind, canvas, team, index = 0) {
  if (kind === '1') return { state: fakePeople(canvas.width, canvas.height) };
  if (kind === 'teamlater' && index === 0) return { state: createState([]) };
  if (kind === 'gone') return goneScene(canvas.width, canvas.height);
  const { img, scale } = workImageOf(canvas);
  const rects = asTeam(kind, index) ? teamRects(canvas.width, canvas.height) : overlapRects(canvas.width, canvas.height);
  const { dets, scene } = describePeople(img, rects.map((r) => ({ rect: scaleRect(r, scale), score: 1 })), scale);
  if (asTeam(kind, index)) return { state: stateFromDets(dets, team, canvas.height), scene, workScale: scale };
  // overlap: 顔の色の特徴は製品と同じ describeFaces で、描いた画素から求める
  let useTeam = team, newTeam;
  if (!useTeam) {
    const kid = dets[1];
    const k = scaleRect(kid.rect, scale);
    useTeam = newTeam = { picks: [makePick(img, k, k.x + k.w / 2, k.y + k.h * 0.3, kid, scene)], rule: 'mark' };
  }
  return {
    state: stateFromDets(dets, useTeam, canvas.height),
    scene,
    workScale: scale,
    faces: describeFaces(canvas, rects.map((r) => ({ rect: figFace(r), score: 1 })), scene.vivid),
    team: newTeam,
  };
}
