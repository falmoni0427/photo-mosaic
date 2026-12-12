// 入口。アプリの本体（js/main.js。検出器などの重いモジュールを読む）より先に、アプリの中のブラウザの扱いを決める
// （2026-12-10。設計メモの「LINE などアプリの中のブラウザ」）
import { externalBrowserUrl, fitPage } from './inapp.js';

// LINE の中のブラウザなら、Safari・Chrome で開き直す（本体は読まない）。移れずに戻ってきたら（URL に印がある）そのまま動く
const away = externalBrowserUrl(navigator.userAgent, location.href);
if (away) {
  location.replace(away);
} else {
  // ページ全体をスクロールさせず、画面の高さを見えている高さに合わせる
  fitPage(window, document);
  // 本体は script 要素で読む。写真を選ぶボタンは本体が操作を受け取れるようになってから有効にする。版（?v=）は入口と同じ
  const main = document.createElement('script');
  main.type = 'module';
  main.src = new URL(`./main.js${new URL(import.meta.url).search}`, import.meta.url).href;
  document.head.append(main);
}
