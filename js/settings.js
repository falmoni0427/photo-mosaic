// 以前の版で端末に保存したチームの色を消す。DOM に依存しない。
// Task 11b fix round 1（利用者と合意）: 色は次回に引き継がない。その回に選んだ写真の中だけで使い、アプリを開き直したら
// 毎回タップから始める。以前の版が保存した値（版 1・版 2）は読まずに消す
export const TEAM_KEY = 'photo-mosaic.team.v2';
export const OLD_TEAM_KEY = 'photo-mosaic.teamColors.v1';

// 保存できない端末（storage が無い・例外）でも例外にしない
export function clearTeam(storage) {
  try {
    storage?.removeItem(TEAM_KEY);
    storage?.removeItem(OLD_TEAM_KEY);
  } catch {
    // 何もしない
  }
}
