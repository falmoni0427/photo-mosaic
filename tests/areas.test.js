import test from 'node:test';
import assert from 'node:assert/strict';
import { areaControls, hitHandle, moveArea, resizeArea, nearEdge, tapHitsSelection, editSlop, HIT, INSET, CORNER_ARM, EDGE_MIN, EDIT_SLOP_FIT, EDIT_SLOP_MIN } from '../js/areas.js';
import { attachGestures, TAP_SLOP } from '../js/gestures.js';

const bounds = { w: 390, h: 430 };
const size = (h) => ({ w: h.x1 - h.x0, h: h.y1 - h.y0 });

test('四隅の丸は、どの大きさの四角でも角にぴったり置く（小さい四角でも外へ離さない。fix round 1）', () => {
  for (const r of [{ x: 100, y: 150, w: 160, h: 120 }, { x: 150, y: 200, w: 20, h: 20 }, { x: 150, y: 200, w: 200, h: 10 }, { x: 100, y: 120, w: 8, h: 82 }]) {
    const c = areaControls(r, bounds);
    assert.deepEqual(c.corners.map((k) => [k.name, k.x, k.y]), [
      ['nw', r.x, r.y], ['ne', r.x + r.w, r.y], ['se', r.x + r.w, r.y + r.h], ['sw', r.x, r.y + r.h],
    ], JSON.stringify(r));
  }
});

test('丸の押せる範囲は 44pt で角から外側へ。四角の内側へは 12px（小さい四角では辺の 1/4）まで、中央は移動に使える', () => {
  for (const r of [{ x: 100, y: 150, w: 160, h: 120 }, { x: 150, y: 200, w: 20, h: 20 }, { x: 150, y: 200, w: 60, h: 8 }]) {
    const c = areaControls(r, bounds);
    for (const k of c.corners) {
      assert.deepEqual(size(k.hit), { w: HIT, h: HIT }, `${k.name} の押せる範囲が 44pt でない`);
      assert.ok(k.hit.x0 <= k.x && k.x <= k.hit.x1 && k.hit.y0 <= k.y && k.y <= k.hit.y1, `${k.name} の角が押せる範囲の外`);
      // 内側へ入る幅
      const inX = k.name.includes('w') ? k.hit.x1 - r.x : r.x + r.w - k.hit.x0;
      const inY = k.name.includes('n') ? k.hit.y1 - r.y : r.y + r.h - k.hit.y0;
      assert.ok(inX <= Math.min(INSET, r.w / 4) + 1e-9 && inY <= Math.min(INSET, r.h / 4) + 1e-9, `${k.name} が内側へ入りすぎ ${inX},${inY}`);
    }
    // 四角の中央は丸に当たらない（移動に使う）
    assert.equal(hitHandle(c, { x: r.x + r.w / 2, y: r.y + r.h / 2 }), null, JSON.stringify(r));
    // 丸どうしの押せる範囲は重ならない
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const a = c.corners[i].hit, b = c.corners[j].hit;
      const over = Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
      assert.ok(!over, `${JSON.stringify(r)}: ${c.corners[i].name} と ${c.corners[j].name} が重なる`);
    }
  }
});

test('写真の上に × は出さない（操作の形に × が無い。消すのは写真の下のボタン。fix round 2）', () => {
  const c = areaControls({ x: 100, y: 150, w: 160, h: 120 }, bounds);
  assert.deepEqual(Object.keys(c).sort(), ['corners', 'edges']);
});

test('四隅の L 字の腕は 10px、短い辺では辺の 1/3 まで縮める（fix round 2）', () => {
  const big = areaControls({ x: 100, y: 150, w: 160, h: 120 }, bounds);
  assert.ok(big.corners.every((k) => k.armX === CORNER_ARM && k.armY === CORNER_ARM));
  const small = areaControls({ x: 100, y: 150, w: 21, h: 12 }, bounds);
  assert.ok(small.corners.every((k) => k.armX === 7 && k.armY === 4), JSON.stringify(small.corners[0]));
});

test('辺の中央の印: 辺が 88px 以上のときだけ出し、押せる範囲は 44pt で外側へ（内側へは 12px まで）。角の印と重ならない', () => {
  const none = areaControls({ x: 100, y: 150, w: 87, h: 87 }, bounds);
  assert.deepEqual(none.edges, []);
  const wide = areaControls({ x: 100, y: 150, w: EDGE_MIN, h: 40 }, bounds);
  assert.deepEqual(wide.edges.map((k) => k.name), ['n', 's'], '横に長い四角は上下の辺だけ');
  const tall = areaControls({ x: 100, y: 150, w: 40, h: 200 }, bounds);
  assert.deepEqual(tall.edges.map((k) => [k.name, k.x, k.y]), [['e', 140, 250], ['w', 100, 250]], '縦に長い四角は左右の辺だけ');
  const r = { x: 100, y: 150, w: 160, h: 120 };
  const c = areaControls(r, bounds);
  assert.deepEqual(c.edges.map((k) => [k.name, k.x, k.y]), [['n', 180, 150], ['s', 180, 270], ['e', 260, 210], ['w', 100, 210]]);
  for (const k of c.edges) {
    assert.deepEqual(size(k.hit), { w: HIT, h: HIT });
    const inside = { n: k.hit.y1 - r.y, s: r.y + r.h - k.hit.y0, e: r.x + r.w - k.hit.x0, w: k.hit.x1 - r.x }[k.name];
    assert.ok(inside <= INSET + 1e-9, `${k.name} が内側へ入りすぎ ${inside}`);
  }
  const all = [...c.corners, ...c.edges];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i].hit, b = all[j].hit;
    assert.ok(!(Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0)), `${all[i].name} と ${all[j].name} が重なる`);
  }
});

test('なぞり始めの印の当たり: 押せる範囲の中なら印の名前（角・辺）、外なら null。四角の中央は移動', () => {
  const c = areaControls({ x: 100, y: 150, w: 160, h: 120 }, bounds);
  assert.equal(hitHandle(c, { x: 100, y: 150 }), 'nw');
  assert.equal(hitHandle(c, { x: 70, y: 120 }), 'nw', '角の外側 30px も角の印');
  assert.equal(hitHandle(c, { x: 100 + INSET + 2, y: 150 + INSET + 2 }), null, '内側 12px より奥は移動');
  assert.equal(hitHandle(c, { x: 270, y: 280 }), 'se');
  assert.equal(hitHandle(c, { x: 180, y: 140 }), 'n');
  assert.equal(hitHandle(c, { x: 275, y: 210 }), 'e');
  assert.equal(hitHandle(c, { x: 180, y: 210 }), null);
});

test('辺の印で大きさを変えると、上下の辺は高さだけ、左右の辺は幅だけが変わる', () => {
  const r = { x: 50, y: 50, w: 100, h: 80 };
  assert.deepEqual(resizeArea(r, 'n', 30, -20, 1000, 800, 10), { x: 50, y: 30, w: 100, h: 100 });
  assert.deepEqual(resizeArea(r, 's', 30, 20, 1000, 800, 10), { x: 50, y: 50, w: 100, h: 100 });
  assert.deepEqual(resizeArea(r, 'e', 30, 20, 1000, 800, 10), { x: 50, y: 50, w: 130, h: 80 });
  assert.deepEqual(resizeArea(r, 'w', -30, 20, 1000, 800, 10), { x: 20, y: 50, w: 130, h: 80 });
  assert.deepEqual(resizeArea(r, 'w', 500, 0, 1000, 800, 10), { x: 140, y: 50, w: 10, h: 80 }, '裏返さない');
});

test('移動は写真の外に出さない。大きさの変更は向かいの角を動かさず、裏返さず、写真の中に収める', () => {
  const r = { x: 50, y: 50, w: 100, h: 80 };
  assert.deepEqual(moveArea(r, 20, -10, 1000, 800), { x: 70, y: 40, w: 100, h: 80 });
  assert.deepEqual(moveArea(r, -500, 5000, 1000, 800), { x: 0, y: 720, w: 100, h: 80 });
  assert.deepEqual(resizeArea(r, 'se', 30, 20, 1000, 800, 10), { x: 50, y: 50, w: 130, h: 100 });
  assert.deepEqual(resizeArea(r, 'nw', -10, 5, 1000, 800, 10), { x: 40, y: 55, w: 110, h: 75 });
  assert.deepEqual(resizeArea(r, 'ne', 0, -100, 1000, 800, 10), { x: 50, y: 0, w: 100, h: 130 });
  // 向かいの角の先まで動かしても裏返さず、最小の大きさで止まる
  assert.deepEqual(resizeArea(r, 'sw', 500, -500, 1000, 800, 10), { x: 140, y: 50, w: 10, h: 10 });
  assert.deepEqual(resizeArea(r, 'se', 5000, 5000, 1000, 800, 10), { x: 50, y: 50, w: 950, h: 750 });
});

test('辺の近く: 辺の内側・外側の d 以内', () => {
  const r = { x: 100, y: 100, w: 100, h: 100 };
  assert.equal(nearEdge(r, 95, 150, 8), true);
  assert.equal(nearEdge(r, 105, 150, 8), true);
  assert.equal(nearEdge(r, 150, 150, 8), false);
  assert.equal(nearEdge(r, 80, 150, 8), false);
});

test('注視のタップ: 選んだモザイクの形の中・印の押せる範囲なら当たり、それ以外（くり抜いた穴の中も）は外れ（ふだんに戻る）', () => {
  // 写真の座標 = 画面の座標（倍率 1）。凹の形（中央下をくり抜いた）
  const shape = [{ x: 100, y: 100, w: 200, h: 100 }, { x: 100, y: 200, w: 50, h: 200 }, { x: 250, y: 200, w: 50, h: 200 }];
  const ctrl = areaControls({ x: 100, y: 100, w: 200, h: 300 });
  const at = (x, y, pad = 0) => tapHitsSelection(shape, ctrl, { x, y }, { x, y }, pad);
  assert.equal(at(200, 150), true, '形の中');
  assert.equal(at(120, 300), true, '形の中（左の柱）');
  assert.equal(at(200, 300), false, 'くり抜いた穴の中は外れ');
  assert.equal(at(500, 150), false, '形の外');
  // 印: 右の辺の中央（外側へ広がる押せる範囲）・右下の角
  assert.equal(at(320, 250), true, '右の辺の中央の印の押せる範囲');
  assert.equal(at(315, 412), true, '右下の角の印の押せる範囲');
  // 指の幅のぶん（pad）は形の外側も当たり
  assert.equal(at(95, 150), false);
  assert.equal(at(95, 150, 6), true);
  // 印が画面の外（ctrl が null）でも形の中は当たり
  assert.equal(tapHitsSelection(shape, null, { x: 200, y: 150 }, { x: 200, y: 150 }), true);
  assert.equal(tapHitsSelection(shape, null, { x: 320, y: 250 }, { x: 320, y: 250 }), false);
});

test('注視で動かす・大きさを変えるになるまでの距離: 拡大していなければ 12px、拡大するほど短く（写真の上で同じ距離）、4px より短くしない（2026-12-09）', () => {
  assert.equal(editSlop(1), EDIT_SLOP_FIT);
  assert.equal(editSlop(0.5), EDIT_SLOP_FIT, '縮小しても長くしない');
  assert.equal(editSlop(undefined), EDIT_SLOP_FIT);
  assert.equal(editSlop(2), 6);
  assert.equal(editSlop(5), EDIT_SLOP_MIN);
  assert.equal(editSlop(20), EDIT_SLOP_MIN);
  // 拡大して（5 倍）5〜10px だけ動かしても、動かす・大きさを変えるになる（以前は 12px 未満をタップとして捨てていた）
  assert.ok(editSlop(5) < 5);
  // ただのタップ（指のずれ 3px まで）はタップのまま
  assert.ok(editSlop(100) > 3);
});

// gestures.js を、画面の要素の代わりの EventTarget で動かす
function fakeGestures(slop) {
  const el = new EventTarget();
  el.getBoundingClientRect = () => ({ left: 0, top: 0 });
  const log = [];
  attachGestures(el, {
    ...(slop === undefined ? {} : { slop: () => slop }),
    tap: () => log.push('tap'),
    dragStart: () => log.push('start'),
    drag: () => {},
    dragEnd: (p0, p) => log.push(`end ${p.x - p0.x}`),
  });
  const fire = (type, x) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: 100 });
    el.dispatchEvent(e);
  };
  return (dx) => { fire('pointerdown', 100); fire('pointermove', 100 + dx); fire('pointerup', 100 + dx); return log.splice(0); };
}

test('指の動きがドラッグになる距離は、触れた所ごとに slop で変えられる（無ければ 8px）', () => {
  const plain = fakeGestures();
  assert.deepEqual(plain(5), ['tap']);
  assert.deepEqual(plain(TAP_SLOP + 1), ['start', `end ${TAP_SLOP + 1}`]);
  const fine = fakeGestures(editSlop(5));
  assert.deepEqual(fine(5), ['start', 'end 5'], '拡大して 5px 動かすとドラッグ');
  assert.deepEqual(fine(3), ['tap'], '3px のずれはタップ');
  const fit = fakeGestures(editSlop(1));
  assert.deepEqual(fit(10), ['tap'], '拡大していなければ 10px のずれはタップ');
});
