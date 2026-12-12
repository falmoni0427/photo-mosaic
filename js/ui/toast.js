// 短いお知らせ（承認済みデザインの「この人はぼかさない設定にしました…」の帯）。写真の上には重ねず、写真の下の案内の
// 場所に出す（Task 8b。下に写っている人が隠れたりタップしにくくなったりしないため）。出ている間は案内の行と入れ替わり
// （onChange で画面に知らせる）、数秒で案内に戻る。編集画面・チームの色の画面で同じ部品・同じ見た目を使う。
// keep: 次の操作まで出しておく（検出できなかったときの案内など）。action: ボタンを 1 つ付ける（押すか次の操作まで残す）。
// next: { text, ...opts } を渡すと、時間が来たら閉じずに続けてその文を出す（2 つのお知らせを上書きせずに伝える）

const ICONS = {
  ok: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6BE3B0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>',
  hide: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FF8A65" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>',
  info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8FA8FF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v6M12 7.5v.5"></path></svg>',
};

// els: { root, icon, text, action }。onChange(visible): 出た・消えたときに呼ぶ（案内の行を隠す・戻すため）
export function createToast(els, { onChange = () => {} } = {}) {
  let timer = 0;
  let sticky = false;

  function hide() {
    clearTimeout(timer);
    const was = !els.root.hidden;
    els.root.hidden = true;
    els.action.hidden = true;
    els.action.onclick = null;
    sticky = false;
    if (was) onChange(false);
  }

  function show(text, { icon = 'ok', ms = 3500, action = null, keep = false, next = null } = {}) {
    clearTimeout(timer);
    els.icon.innerHTML = ICONS[icon] ?? ICONS.ok;
    els.text.textContent = text;
    if (action) {
      els.action.textContent = action.label;
      els.action.hidden = false;
      els.action.onclick = () => { hide(); action.run(); };
    } else {
      els.action.hidden = true;
      els.action.onclick = null;
    }
    const was = !els.root.hidden;
    els.root.hidden = false;
    // ボタン付きは、押すか次の操作まで残す
    sticky = keep || !!action;
    if (!sticky && ms > 0) timer = setTimeout(next ? () => show(next.text, next) : hide, ms);
    if (!was) onChange(true);
  }

  return {
    show,
    hide,
    visible: () => !els.root.hidden,
    // 利用者が何か操作したら、出しっぱなしの案内を下げる
    dismissSticky() { if (sticky) hide(); },
  };
}
