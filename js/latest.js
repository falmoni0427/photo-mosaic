// 「最後に頼まれたものだけを、少しずつ作る」仕組み（Task 8b。DOM に依存しない）。
// 編集画面のタップでは、枠の色はその場で変え、ぼかした絵は後から追いつかせる。続けてタップしたら、途中まで作った絵は
// 捨てて、最後の状態の絵だけを作る。計算は generator（next() で少し進み、done で value が結果）で渡し、slice ミリ秒ずつ
// 区切って進める（間にタップなどの操作を受け付けるため）。
//
// opts:
//   start(job) → iterator    計算を始める
//   finish(key, value)        出来上がった（最後に頼まれたものだけ。古いものは呼ばない）
//   isDone(key) → bool       その鍵の絵がもう出来ているか（写真を開いた直後にその場で作った場合など）
//   defer(fn)                 少し後で fn を呼ぶ（ブラウザでは setTimeout(fn, 0)）
//   deferIdle(fn)             先読み用の後回し。省略した場合は defer と同じ
//   now() → ミリ秒
//   slice                     1 回に続けて計算する長さ（ミリ秒）
// 空いている間の計算（idle(iterator)。写真を開いた後に、人ごとのぼかした絵を先に作っておく）は、頼まれたものが無く、
// canIdle() が true のときだけ進める（指で操作している間は止めて、タップの反応を遅らせない）。止めている間は
// later(fn)（少し長めの間をおいて呼ぶ）で見直す
export function createLatest({
  start, finish, isDone, defer, now, slice = 12, canIdle = () => true,
  deferIdle = defer, later = deferIdle,
}) {
  let want = null;       // { key, job } 最後に頼まれたもの
  let running = null;    // { key, it } 作っている途中のもの
  let idleIt = null;
  let scheduled = false;
  let scheduledIdle = false;
  let waitingIdle = false;
  let waiters = [];

  function settle() {
    const w = waiters;
    waiters = [];
    for (const fn of w) fn();
  }

  function kick() {
    if (want && !scheduled) {
      scheduled = true;
      defer(() => { scheduled = false; step(); });
    } else if (!want && idleIt && !scheduledIdle && !waitingIdle) {
      scheduledIdle = true;
      deferIdle(() => {
        scheduledIdle = false;
        if (!scheduled) step();
      });
    }
  }

  function step() {
    const t0 = now();
    if (want) {
      // 頼まれたものが変わっていたら、途中の計算を捨てて最後のものから始める
      if (!running || running.key !== want.key) running = { key: want.key, it: start(want.job) };
      for (;;) {
        const r = running.it.next();
        if (r.done) {
          const { key } = running;
          running = null;
          want = null;
          finish(key, r.value);
          settle();
          break;
        }
        if (now() - t0 >= slice) break;
      }
    } else if (idleIt) {
      if (!canIdle()) {
        // 操作中は空いている間の計算を止め、少し後で見直す（その間に頼まれたものは、すぐに始める）
        if (!waitingIdle) {
          waitingIdle = true;
          later(() => { waitingIdle = false; if (!scheduled) step(); });
        }
        return;
      }
      for (;;) {
        const r = idleIt.next();
        if (r.done) { idleIt = null; break; }
        if (now() - t0 >= slice) break;
      }
    }
    if (want || idleIt) kick();
  }

  return {
    // key の絵を頼む。もう出来ていれば true（何もしない）、そうでなければ false（後で finish が呼ばれる）
    request(key, job) {
      if (isDone(key)) {
        // 最後に頼まれたものが出来ている絵に戻った（取り消しなど）: 作っている途中のものは捨てる
        if (want) { want = null; running = null; settle(); }
        return true;
      }
      if (!want || want.key !== key) want = { key, job };
      kick();
      return false;
    },
    // 頼まれたものが出来上がっているか
    ready: () => !want,
    // 頼まれたものが出来上がったら解決する（もう出来ていればすぐ）
    whenReady() {
      if (!want) return Promise.resolve();
      return new Promise((ok) => waiters.push(ok));
    },
    // 空いている間に進める計算を置く（前のものは捨てる）
    idle(it) {
      idleIt = it;
      kick();
    },
    // 写真を移ったときなど: 頼まれたもの・途中の計算・空いている間の計算を捨てる（待っている人には解決を返す）
    reset() {
      want = null;
      running = null;
      idleIt = null;
      settle();
    },
  };
}
