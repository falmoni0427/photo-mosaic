// アプリの中のブラウザ（LINE など）で開いたとき（2026-12-10。設計メモの「LINE などアプリの中のブラウザ」）。
//   1. LINE の中のブラウザなら、同じ URL に openExternalBrowser=1 を付けて開き直す。LINE はそれを Safari・Chrome で開く。
//      付けた後も LINE の中のまま（外のブラウザに移れない古い LINE など）なら、もう移らない（行ったり来たりしない）。
//      アプリはそのまま LINE の中で動く
//   2. ページ全体はスクロールさせない。画面の高さは、見えている高さ（visualViewport）に合わせる（CSS の --app-h）
// externalBrowserUrl と visibleHeight は DOM に依存しない（tests/inapp.test.js）

export const EXTERNAL_PARAM = 'openExternalBrowser';

// LINE の中のブラウザの UA には「Line/<版>」が入る（iOS「… Mobile/15E148 Safari Line/13.16.0」、
// Android「… Mobile Safari/537.36 Line/13.16.0/IAB」）。大文字・小文字は区別する（「LINE」だけの別のアプリには当てない）
const LINE_UA = /(?:^|\s)Line\/\d/;

export function isLineApp(ua) {
  return LINE_UA.test(String(ua ?? ''));
}

// LINE の中のブラウザで、URL にまだ openExternalBrowser が無ければ、それを付けた URL（今のクエリとハッシュは残す）。
// それ以外は null（移らない）
export function externalBrowserUrl(ua, href) {
  if (!isLineApp(ua)) return null;
  let u;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.searchParams.has(EXTERNAL_PARAM)) return null;
  u.search = u.search ? `${u.search}&${EXTERNAL_PARAM}=1` : `?${EXTERNAL_PARAM}=1`;
  return u.href;
}

// 見えている高さ（CSS ピクセル。端数は切り捨て）。ページを指で拡大している間（scale > 1）は、拡大していないときの高さに直す
export function visibleHeight(win) {
  const vv = win.visualViewport;
  const h = vv ? vv.height * (vv.scale > 0 ? vv.scale : 1) : win.innerHeight;
  return Number.isFinite(h) && h > 0 ? Math.floor(h) : 0;
}

// el から上（body の手前まで）に、中でスクロールする所（overflow-y が auto・scroll で、中身がはみ出している）があるか
function scrollsInside(el, win) {
  for (let e = el; e && e.nodeType === 1 && e !== e.ownerDocument.body; e = e.parentElement) {
    const o = win.getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return true;
  }
  return false;
}

// ページ全体をスクロールさせない（css/app.css の html・body と合わせて）。
// 画面（.screen）の高さを見えている高さにし（--app-h）、見えている高さが変わるたびに合わせ直す。
// 写真の面の外（上のバー・下のボタン）から始めた 1 本指のなぞりでも、ページを動かさない（はじめの画面のように中で
// スクロールする所は、その中でスクロールする）。2 本指は、写真の面に触れている指があるときだけ止める
// （写真の面の外の 2 本指は Safari と同じ。写真の面の中は js/gestures.js も止める）
export function fitPage(win, doc) {
  const root = doc.documentElement;
  const fit = () => {
    const h = visibleHeight(win);
    if (h > 0) root.style.setProperty('--app-h', `${h}px`);
    if (win.scrollY || win.scrollX) win.scrollTo(0, 0);
  };
  const fitSoon = () => {
    fit();
    win.requestAnimationFrame?.(fit);
  };
  fit();
  win.visualViewport?.addEventListener('resize', fitSoon);
  win.addEventListener('resize', fitSoon);
  win.addEventListener('orientationchange', fitSoon);
  doc.addEventListener('touchmove', (e) => {
    if (!e.cancelable) return;
    const onStage = [...e.touches].some((t) => t.target?.closest?.('.stage'));
    if (onStage || (e.touches.length === 1 && !scrollsInside(e.target, win))) e.preventDefault();
  }, { passive: false });
}
