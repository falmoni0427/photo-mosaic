import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colorSignature, similarity, SIG_BINS, isSmall, toPerson, decide, teamScore, makePick, pickColorName,
  rememberable, memoryMatches, MARK_LEVELS, SAME_SIM_MIN, MEMORY, BODY, TORSO, HUE_NAMES, pickAtPoint, markThresholds, MARK_RELAXED,
} from '../js/classify.js';
import { hueName } from '../js/colornames.js';
import { describePeople } from '../js/people.js';
import { hueOf } from '../dev/fakecolors.js';

// 床色の上に人を並べた合成写真。人は 100×300。胴体（上から 15%〜60%）を top / bottom の 2 色で塗り、
// sleeves があれば左右 20% をその色にする（白の袖など）。色は合成の値で、実在のチームの色ではない
const FLOOR = [181, 122, 67];
const SKIN = [240, 200, 160];
const BLACK = [15, 15, 18];
function scene(people, W = 1200, H = 400) {
  const data = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, c) => data.set([...c, 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, FLOOR);
  const rects = people.map((p, i) => ({ x: 20 + i * 130, y: 50, w: 100, h: 300 }));
  people.forEach((p, i) => {
    const r = rects[i];
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const fy = y / r.h, fx = x / r.w;
      let c;
      if (fy < 0.15) c = fx > 0.3 && fx < 0.7 ? SKIN : FLOOR;
      else if (fy < 0.6) {
        c = fy < 0.375 ? p.top : p.bottom ?? p.top;
        if (p.sleeves && (fx < 0.2 || fx > 0.8)) c = p.sleeves;
      } else c = fx > 0.15 && fx < 0.85 ? BLACK : FLOOR;
      put(r.x + x, r.y + y, c);
    }
  });
  const img = { data, width: W, height: H };
  const { dets, scene: sc } = describePeople(img, rects.map((rect) => ({ rect, score: 1 })), 1);
  return { img, dets, scene: sc, rects };
}
const TEAM_A = [20, 120, 60];   // チームの色 A（合成の値）
// チームの色 A の、アプリの色の名前の表での名前（色相から求める。表そのものは下の「色の名前」で確かめる）
const TEAM_A_NAME = hueName(hueOf(TEAM_A));
const KIDS = {
  teamDark: { top: TEAM_A, bottom: BLACK },
  teamLight: { top: TEAM_A, bottom: TEAM_A, sleeves: [240, 240, 240] },
  black: { top: [22, 30, 45], bottom: [22, 30, 45] },          // 体育館の照明で青みを帯びた黒
  other: { top: [225, 230, 40], bottom: [225, 230, 40] },
  navy: { top: [30, 40, 110], bottom: [30, 40, 110] },
};
const names = Object.keys(KIDS);
const S = scene(names.map((n) => KIDS[n]));
const det = (n) => S.dets[names.indexOf(n)];
const tap = (n) => {
  const d = det(n);
  return makePick(S.img, d.rect, d.rect.x + d.rect.w / 2, d.rect.y + d.rect.h * 0.3, d, S.scene);
};

test('特徴は SIG_BINS 個で合計 1', () => {
  const s = det('teamDark').torsoSig;
  assert.equal(s.length, SIG_BINS);
  assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - 1) < 1e-6);
});

test('目印の色: チームの色 A＋黒の子を 1 人教えると、チームの色 A（白の袖）の子も同じチーム。黒い服・別の色の服・紺は当てはまらない', () => {
  const pick = tap('teamDark');
  assert.ok(pick.bins, 'チームの色 A の目印が取れる');
  assert.equal(pick.level, 'bright');
  assert.equal(pickColorName(pick), TEAM_A_NAME);
  const team = { picks: [pick], rule: 'mark' };
  const got = Object.fromEntries(names.map((n) => [n, decide(det(n), team, 400)]));
  assert.deepEqual(got, { teamDark: 'keep', teamLight: 'keep', black: 'hide', other: 'hide', navy: 'hide' });
});

test('目印の色: チームの色 A（白の袖）の子を教えても、チームの色 A＋黒の子は同じチーム（白い袖・黒の割合の違いに左右されない）', () => {
  const team = { picks: [tap('teamLight')], rule: 'mark' };
  assert.equal(decide(det('teamDark'), team, 400), 'keep');
  assert.equal(decide(det('black'), team, 400), 'hide');
});

test('黒い服の子を教えても、目印にならない黒では他の黒い服の人を残さない（同じ服だけで判定）', () => {
  const pick = tap('black');
  assert.equal(pick.bins, null);
  const team = { picks: [pick], rule: 'mark' };
  assert.equal(decide(det('black'), team, 400), 'keep');        // 同じ服（類似度 1）
  assert.equal(decide(det('teamDark'), team, 400), 'hide');
  assert.equal(decide(det('navy'), team, 400), 'hide');
});

test('写真全体に多い色（床・カーテン）は目印にしない', () => {
  // 床と同じ色のユニフォームの子
  const s = scene([{ top: FLOOR, bottom: FLOOR }, KIDS.teamDark]);
  const d = s.dets[0];
  const pick = makePick(s.img, d.rect, d.rect.x + 50, d.rect.y + 90, d, s.scene);
  assert.equal(pick.bins, null);
});

test('顔（肌の色）をタップしても肌は目印にしない。彩度の高い赤のユニフォームは目印になる', () => {
  const s = scene([{ top: SKIN, bottom: SKIN }, { top: [220, 30, 30], bottom: [220, 30, 30] }, KIDS.teamDark]);
  const pk = (i) => makePick(s.img, s.dets[i].rect, s.dets[i].rect.x + 50, s.dets[i].rect.y + 90, s.dets[i], s.scene);
  assert.equal(pk(0).bins, null);
  assert.equal(pickColorName(pk(1)), '赤');
});

test('顔をタップしても、目印は顔の周り（後ろの人・壁）ではなく、その人の胴体から取る', () => {
  // チームの色 A の子の頭の高さの両脇に青い板（後ろのマット）がある写真
  const s = scene([KIDS.teamDark, KIDS.navy, { top: [40, 90, 220], bottom: [40, 90, 220] }]);
  const d = s.dets[0];
  for (let y = d.rect.y; y < d.rect.y + d.rect.h * 0.15; y++) {
    for (let x = d.rect.x; x < d.rect.x + d.rect.w; x++) {
      if (x > d.rect.x + 30 && x < d.rect.x + 70) continue;   // 顔はそのまま
      s.img.data.set([40, 90, 220, 255], (y * s.img.width + x) * 4);
    }
  }
  const face = makePick(s.img, d.rect, d.rect.x + 50, d.rect.y + 20, d, s.scene);
  assert.equal(pickColorName(face), TEAM_A_NAME);
  const team = { picks: [face], rule: 'mark' };
  assert.equal(decide(s.dets[1], team, 400), 'hide');
  assert.equal(decide(s.dets[2], team, 400), 'hide');
});

test('青・紺は目印にしない（照明で黒い服が紺に写り、審判や相手にも多い）。青のユニフォームは同じ服だけで判定', () => {
  const s = scene([{ top: [40, 90, 220], bottom: [40, 90, 220] }, { top: [45, 95, 215], bottom: [45, 95, 215] }, KIDS.navy]);
  const pk = makePick(s.img, s.dets[0].rect, s.dets[0].rect.x + 50, s.dets[0].rect.y + 90, s.dets[0], s.scene);
  assert.equal(pk.bins, null);
  const team = { picks: [pk], rule: 'mark' };
  assert.equal(decide(s.dets[2], team, 400), 'hide');
});

test('山が藍色なら、青を削った残りの紫の肩も目印にしない', () => {
  const s = scene([{ top: [70, 40, 200], bottom: [70, 40, 200] }, { top: [140, 40, 200], bottom: [140, 40, 200] }]);
  const pk = makePick(s.img, s.dets[0].rect, s.dets[0].rect.x + 50, s.dets[0].rect.y + 90, s.dets[0], s.scene);
  assert.equal(pk.bins, null);
});

test('目印の山の端が青にかかる区分は削る（目印の山が 200 度台に広がっても、青い服が当てはまらない）', () => {
  const s = scene([{ top: [20, 140, 120], bottom: [20, 120, 150] }, { top: [40, 110, 200], bottom: [40, 110, 200] }]);
  const pk = makePick(s.img, s.dets[0].rect, s.dets[0].rect.x + 50, s.dets[0].rect.y + 90, s.dets[0], s.scene);
  assert.ok(pk.bins, '青より手前の目印は取れる');
  for (const b of pk.bins) assert.ok((b + 0.5) * 10 < 195, `青の区分 ${b * 10} 度が残っている`);
  assert.equal(decide(s.dets[1], { picks: [pk], rule: 'mark' }, 400), 'hide');
});

test('目印＋黒の案は、黒の割合も要る（チームの色 A（白の袖）の子は外れる）。同じ服の案はほぼ同じ服だけ', () => {
  const pick = tap('teamDark');
  const dark = { picks: [pick], rule: 'markDark' };
  assert.equal(decide(det('teamDark'), dark, 400), 'keep');
  assert.equal(decide(det('teamLight'), dark, 400), 'hide');
  const same = { picks: [pick], rule: 'same' };
  assert.equal(decide(det('teamDark'), same, 400), 'keep');
  assert.equal(decide(det('teamLight'), same, 400), 'hide');
  assert.ok(similarity(det('teamLight').torsoSig, pick.sig) < SAME_SIM_MIN);
});

test('タップした高さ（枠の上から何割か）を記録する（脚の高さで選んだ枠を見分けに使わないため）', () => {
  const d = det('teamDark');
  assert.ok(Math.abs(makePick(S.img, d.rect, d.rect.x + 50, d.rect.y + d.rect.h * 0.3, d, S.scene).tapRelY - 0.3) < 1e-9);
});

test('複数の子を教えれば、どれかの目印に当てはまる人を残す（男女で色が違うチーム）', () => {
  const s = scene([KIDS.teamDark, { top: [200, 30, 120], bottom: BLACK }, { top: [205, 35, 125], bottom: [205, 35, 125] }, KIDS.other]);
  const pk = (i) => makePick(s.img, s.dets[i].rect, s.dets[i].rect.x + 50, s.dets[i].rect.y + 90, s.dets[i], s.scene);
  const teamA = pk(0), pink = pk(1);
  assert.equal(pickColorName(pink), 'ピンク');
  assert.equal(decide(s.dets[2], { picks: [teamA], rule: 'mark' }, 400), 'hide');
  assert.equal(decide(s.dets[2], { picks: [teamA, pink], rule: 'mark' }, 400), 'keep');
  assert.equal(decide(s.dets[3], { picks: [teamA, pink], rule: 'mark' }, 400), 'hide');
});

test('押した所から色を取る: 服を押せば目印が取れ、同じチームの子だけが当てはまる（人がいなくても取れる）', () => {
  const d = det('teamDark');
  for (const person of [d, null]) {
    const r = pickAtPoint(S.img, d.rect.x + 50, d.rect.y + 80, S.scene, person);
    assert.equal(r.reason, 'ok');
    assert.equal(pickColorName(r.pick), TEAM_A_NAME);
    assert.equal(r.pick.sig.length, SIG_BINS);
    const team = { picks: [r.pick], rule: 'mark' };
    const got = Object.fromEntries(names.map((n) => [n, decide(det(n), team, 400)]));
    assert.deepEqual(got, { teamDark: 'keep', teamLight: 'keep', black: 'hide', other: 'hide', navy: 'hide' });
  }
});

test('押した所から色を取る: 顔（頭の高さ）は skin、床は floor、写真の外は outside（どれも pick なし）', () => {
  const d = det('teamDark');
  assert.deepEqual(pickAtPoint(S.img, d.rect.x + 50, d.rect.y + 20, S.scene, d), { reason: 'skin', pick: null });
  assert.deepEqual(pickAtPoint(S.img, d.rect.x + 50, d.rect.y + 20, S.scene, null), { reason: 'floor', pick: null });
  assert.deepEqual(pickAtPoint(S.img, 600, 380, S.scene, null), { reason: 'floor', pick: null });
  assert.deepEqual(pickAtPoint(S.img, -1, 10, S.scene, null), { reason: 'outside', pick: null });
});

test('押した所から色を取る: 黒の地を押しても、近くの目立つ色を目印にする。黒だけの服は plain（今の方式に回す）', () => {
  // 胴体の上が黒で、すぐ下にチームの色 A の帯がある子（黒いユニフォームの線など）と、黒だけの服の人
  const s = scene([{ top: BLACK, bottom: TEAM_A }, KIDS.black, KIDS.other, { top: BLACK, bottom: BLACK }]);
  const d = s.dets[0];
  const r = pickAtPoint(s.img, d.rect.x + 50, d.rect.y + 70, s.scene, d);
  assert.equal(r.reason, 'ok');
  assert.equal(pickColorName(r.pick), TEAM_A_NAME);
  // どの案（目印・目印＋黒・同じ服だけ）でも、黒だけの服の人は残らない（同じ服は押した所の黒ではなく胴体どうしで比べる）
  for (const rule of ['mark', 'markDark', 'same']) {
    for (const i of [1, 3]) assert.equal(decide(s.dets[i], { picks: [r.pick], rule }, 400), 'hide', `${rule} ${i}`);
  }
  assert.deepEqual(r.pick.sig, d.torsoSig);
  const plain = pickAtPoint(s.img, s.dets[1].rect.x + 50, s.dets[1].rect.y + 90, s.scene, s.dets[1]);
  assert.equal(plain.reason, 'plain');
  assert.equal(plain.pick.bins, null);
});

test('押した所から色を取る: 目印が押した人に当てはまらなければ使わない。肌に近い色相（赤）は押した所からは取らない', () => {
  const s = scene([{ top: [220, 30, 30], bottom: [220, 30, 30] }, KIDS.teamDark]);
  const red = s.dets[0];
  assert.equal(pickAtPoint(s.img, red.rect.x + 50, red.rect.y + 90, s.scene, red).reason, 'plain');
  // チームの色 A の子の胴体を押しても、人として赤の子を渡したら（指がずれて隣の枠を選んだ）目印にしない
  const team = s.dets[1];
  assert.equal(pickAtPoint(s.img, team.rect.x + 50, team.rect.y + 80, s.scene, { ...red }).reason, 'plain');
});

test('肌から離れた色相の目印は緩めた基準（MARK_RELAXED）、肌に近い色相は今までの基準（MARK_LEVELS）', () => {
  assert.equal(markThresholds('bright', [15, 16, 17]), MARK_RELAXED.bright);
  assert.equal(markThresholds('dark', [15, 16, 17]), MARK_RELAXED.dark);
  assert.equal(markThresholds('bright', [0, 1, 2]), MARK_LEVELS.bright);
  assert.equal(markThresholds('dark', [35, 0]), MARK_LEVELS.dark);
  for (const lv of ['bright', 'dark']) {
    assert.ok(MARK_RELAXED[lv].A <= MARK_LEVELS[lv].A && MARK_RELAXED[lv].R <= MARK_LEVELS[lv].R);
    assert.ok(MARK_RELAXED[lv].R >= 0.1, '割合 R は他人を外す主な条件なので 0.1 より下げない');
  }
});

test('teamScore の strict（顔の下の服の色に使う）は緩めた基準を使わない', () => {
  const hue = Array.from({ length: 36 }, (_, i) => (i === 16 ? 0.02 : 0));
  const person = { mark: { bright: hue, dark: hue, darkFrac: 0 }, torsoSig: new Array(SIG_BINS).fill(0) };
  const team = { picks: [{ sig: new Array(SIG_BINS).fill(0), bins: [15, 16, 17], level: 'bright', darkFrac: 0 }], rule: 'mark' };
  assert.ok(teamScore(person, team) >= 1);
  assert.ok(teamScore(person, team, { strict: true }) < 1);
});

test('未設定・小さい人物は隠す。teamScore は 1 以上で当てはまる', () => {
  const team = { picks: [tap('teamDark')], rule: 'mark' };
  const p = toPerson(det('teamLight'), null, 400);
  assert.deepEqual([p.teamScore, p.decision], [null, 'hide']);
  assert.ok(teamScore(det('teamLight'), team) >= 1);
  assert.ok(teamScore(det('other'), team) < 1);
  const small = { ...det('teamLight'), rect: { x: 0, y: 0, w: 10, h: 30 } };
  assert.ok(isSmall(small.rect, 400));
  assert.equal(decide(small, team, 400), 'hide');
});

test('段階ごとの基準: dark は bright より多くの目印を求める', () => {
  assert.ok(MARK_LEVELS.dark.vMin < MARK_LEVELS.bright.vMin);
  assert.ok(MARK_LEVELS.dark.A >= MARK_LEVELS.bright.A);
});

test('色相区切りをまたぐ近い色も服の割合は似ている（区切りの近くで片側に寄らない）', () => {
  const s = scene([{ top: [132, 200, 60] }, { top: [128, 200, 60] }]);
  assert.ok(similarity(colorSignature(s.img, s.rects[0], TORSO), colorSignature(s.img, s.rects[1], TORSO)) >= 0.9);
});

test('合成のチームの色 A は、色の名前の表で 160 度と同じ名前（表そのものは tests/colornames.test.js）', () => {
  assert.equal(TEAM_A_NAME, hueName(160));
  assert.equal(TEAM_A_NAME, HUE_NAMES.green);
});

test('服装の記憶: はっきりした色（ユニフォーム）の人・チームの色に近い人は覚えない。全身と胴体の両方が似た人に当てる', () => {
  const team = { picks: [tap('teamDark')], rule: 'mark' };
  const P = (n) => toPerson(det(n), team, 400);
  assert.equal(rememberable(P('other')), false);       // 別の色のユニフォーム
  assert.equal(rememberable(P('teamLight')), false);   // チームの色に近い
  assert.equal(rememberable(P('black')), true);         // 黒い私服
  const mem = { body: det('black').bodySig, torso: det('black').torsoSig };
  assert.equal(memoryMatches(P('black'), mem), true);
  assert.equal(memoryMatches(P('navy'), mem), false);
  assert.equal(memoryMatches(P('other'), mem), false);
  // 胴体が似ていても全身が似ていなければ当てない
  assert.equal(memoryMatches({ ...P('black'), bodySig: colorSignature(S.img, det('other').rect, BODY) }, mem), false);
  assert.ok(MEMORY.bodyMin >= 0.7 && MEMORY.torsoMin >= 0.7);
});
