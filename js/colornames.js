// 色の名前（候補の名前「〈色〉のユニフォームの人」に使う）。DOM に依存しない。
// このファイルには、どのチームにも使う一般的な色の名前の表だけを置く。写真・チームに結びつく記述をここに書かない。
// 写真に結びつく語の検査（README の「公開する前の確かめ」）は、色の名前を含むこのファイルとそのテスト
// （tests/colornames.test.js）だけを対象から外している。

export const HUE_NAMES = {
  red: '赤',
  orange: 'オレンジ',
  yellow: '黄色',
  yellowGreen: '黄緑',
  green: '緑',
  blue: '青',
  navy: '紺',
  purple: '紫',
  pink: 'ピンク',
};

// 色相（度、0〜360）と目印の段階（'bright' | 'dark'）から色の名前。青の範囲は、暗い段階では紺と呼ぶ
export function hueName(deg, level) {
  const N = HUE_NAMES;
  if (deg < 15 || deg >= 345) return N.red;
  if (deg < 45) return N.orange;
  if (deg < 70) return N.yellow;
  if (deg < 100) return N.yellowGreen;
  if (deg < 195) return N.green;
  if (deg < 250) return level === 'dark' ? N.navy : N.blue;
  if (deg < 290) return N.purple;
  return N.pink;
}
