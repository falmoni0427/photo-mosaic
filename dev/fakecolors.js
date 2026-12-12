// スモークテストの合成の人の色（数値だけ。実在のチームの色ではない）。dev/fakescene.js（絵を描く）と tools/smoke.mjs
// （候補の名前の期待値を、色相からアプリの色の名前の表で求める）が使う。DOM に依存しない
export const FAKE_COLORS = {
  floor: [181, 122, 67],
  skin: [240, 200, 160],
  legs: [15, 15, 18],
  teamA: [20, 120, 60],      // チームの色 A
  dark: [15, 15, 18],
  black: [25, 25, 30],
  light: [240, 240, 240],
  white: [235, 235, 235],
  other1: [225, 230, 40],    // 別の色の服 1
  other2: [40, 90, 220],     // 別の色の服 2
};

// RGB の色相（度、0〜360）
export function hueOf([r, g, b]) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
