// 編集画面とはじめの画面で、JS が出す文言（画面に最初から出ている文言は index.html）。
// 言葉を変えるときは、ここと index.html を直す（Task 10。編集画面の名詞・操作は「モザイク」にそろえた。設計メモの
// 「画面の言葉は「モザイク」にそろえる」）。モザイクをかけない人を選ぶ画面（チームの色の画面）の文言は index.html と js/ui/setup.js
export const START = {
  preparing: '写真の中の人を見つける準備をしています。初めて使うときは、少し時間がかかります。',
  finding: '写真の中の人を見つけています。',
  slowNote: '時間がかかっています。画面を閉じずに、もう少しお待ちください。',
  unreadable: '写真を読み込めませんでした。別の写真を選んでください。',
};

export const EDITOR = {
  // 人が見つからなかった写真（Task 12 で「モザイク」と［＋ モザイクを足す］に合わせた。仮。利用者の確認待ち）
  failed: '自動で人を見つけられませんでした。モザイクは「モザイクを足す」で足せます。',
  // はじめの写真で人が見つからなかった・検出に失敗した（選ぶ画面を出さずに編集画面へ。最終レビュー I2。利用者確認済み）
  entryFailed: '人を見つけられませんでした。自分で囲んでください。',
  // 検出器（同梱の AI）を読み込めなかった・時間切れ（I1・M11。2026-12-11 に利用者と合意）
  failedLoad: '準備に失敗しました。電波のよい所で、もう一度写真を選んでください。',
  // 人物検出が失敗・時間切れ（I1・M11。仮。利用者の確認待ち）
  failedDetect: '人を見つける処理に失敗しました。もう一度写真を選んでください。',
  // モザイクが 1 つも無い写真の保存の前の確認（I1。Task 10 で「モザイク」に。利用者確認済み）
  noBlurAsk: 'どこにもモザイクがかかっていません。このまま保存しますか？',
  noBlurOk: '保存する',
  // 1 枚目の「前へ」で、はじめの画面に戻る前の確認（M12）
  homeAsk: 'はじめの画面に戻りますか？編集した内容は消えます。',
  homeOk: '戻る',
  homeLabel: 'はじめの画面に戻る',
  prevPhotoLabel: '前の写真',
  // 保存の準備中・写真を開いている間（画面の中央）
  saving: '保存の準備をしています',
  loading: '写真を読み込んでいます',
  finding: '写真の中の人を見つけています',
  // モザイクを消す確認（Task 10 で「モザイク」に。利用者確認済み）
  areaAsk: 'このモザイクを消しますか？',
  areaOk: '消す',
  cancel: 'やめる',
  saved: '写真を保存しました。',
  retry: '保存の準備ができました。',
  retryOk: '保存する',
  saveFailed: '保存できませんでした。もう一度「保存」を押してください。',
  skipped: 'この写真は開けませんでした。次の写真に進みます。',
  skippedBack: 'この写真は開けませんでした。',
  unreadable: '写真を読み込めませんでした。別の写真を選んでください。',
  // 案内の 1 行目（2 行目「2本指で拡大・移動できます。」は index.html のまま）。ふだんと注視で入れ替える（Task 12。利用者確認済み）
  helpNormal: 'モザイクをタップすると、位置やサイズを変更できます。',
  helpFocus: '枠の中や角をなぞると、位置やサイズを変更できます。',
  // 注視の数（◀「モザイク N / M」▶。面積の大きい順で N 番目）
  count: (n, m) => `モザイク ${n} / ${m}`,
};

export function detectionFailureMessage(failure, isEntry) {
  if (failure === 'load') return EDITOR.failedLoad;
  if (failure === 'none') return isEntry ? EDITOR.entryFailed : EDITOR.failed;
  if (failure === 'detect') return isEntry ? EDITOR.entryFailed : EDITOR.failedDetect;
}
