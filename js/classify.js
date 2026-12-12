// 服の色による自チーム判定。画像は {data: Uint8ClampedArray(RGBA), width, height}。DOM に依存しない。
//
// ■ 2 種類の特徴
//   1. 服の色の割合（Signature、SIG_BINS = 52、合計 1）: 「タップした人と同じ服」「服装の記憶」に使う
//      有彩色（彩度 >= CHROMA_S_MIN かつ 明度 >= CHROMA_V_MIN）: 48 区分
//        index = (色相区分 * 2 + 彩度区分) * 2 + 明度区分（色相は 30 度 × 12、近い 2 区分に按分）
//      無彩色（白・灰・黒）: 4 区分 index = 48 + floor(明度 * 4)。zone.achromaWeight の重みで数える
//   2. 目印の色（色相のヒストグラム、MARK_HUE_BINS = 36、10 度刻み、近い 2 区分に按分）: 自チームの判定に使う
//      胴体（MARK_ZONE）の画素のうち、彩度 >= MARK_S_MIN で、明度が段階ごとの下限以上の画素を色相で数え、
//      胴体の全画素数で割る（合計 = 有彩色の画素の割合）。暗すぎる画素（黒）と彩度の低い画素（白・灰）は数えない。
//      段階は 2 つ: bright（明度 0.25 以上。体育館の照明で黒い服は 0.1〜0.2 に青みを帯びて写るので、黒を数えない）と
//      dark（明度 0.1 以上。濃い色のユニフォームが暗く写り bright では目印が取れない子のため）。
//
// ■ 判定（2026-12-06 Task 6b。通し確認で、濃い色＋黒のユニフォームの子を 1 人教えると黒い服の審判などが残り、
//   同じ色＋白のユニフォームの自チームの子が外れたため、割合の比較から目印の色に変えた）
//   - 教えた子の「目印」: タップした所の周り（枠の幅の TAP_WINDOW 倍の正方形）の色相ヒストグラムで、
//     最も多い色相区分から、その MARK_SPREAD 倍以上ある隣の区分までを（最大 MARK_MAX_BINS 区分）目印の色相とする。
//     タップした所で取るのは、密集した所では枠の胴体の位置に隣の人（黒い服の大人など）が入るため。
//     写真全体に MARK_COMMON_MAX を超えて写っている色（床・壁・カーテン）や、窓の中で MARK_TEACH_MIN 未満の色は
//     目印にしない。bright で取れなければ dark で取る。どちらでも取れなければ（白・黒・灰のユニフォームなど）、
//     その子は「同じ服」の判定（割合の類似度 >= SAME_SIM_MIN）だけを使う。
//   - 残す: 小さくない人で、教えた子のどれかについて、胴体の目印の色の量 >= A かつ 有彩色のうちの割合 >= R
//     （段階ごとの値は MARK_LEVELS）。白い袖や黒いパンツの割合が違っても目印の色があれば残り、
//     目印を持たない別の色・紺・黒の服は残らない。
//   - 「違う人」（ネガティブ例）を教える機能は、利用者の決定でなくした（fix round 3。設定画面の同じタップが
//     追加・違う人・取り消しの 3 つの意味を持ち分かりにくく、審判を外そうとしたタップで色が増えるおそれがあったため）。
//   - 調整の記録: サンプル 6 枚（正解の点つき）で、1 人だけ教える 34 通りと既定の 3 人教えの、すべての案で
//     相手側が 1 人も残らない範囲（bright の A 0.025〜0.05・R 0.17〜0.25、dark の A 0.03〜0.07・R 0.1〜0.25）の
//     中ほどを選んだ。bright の A 0.03・R 0.15 では、自チームの子の手が入った他人の枠が残った。
//     教えた写真の写り方（白の具合）によって目印の色相は 60 度ほどずれるので、別の会場の写真では残る子が
//     減ることがある（隠す側に倒れる）。
//   - 肌・木の床らしい画素（SKIN）は目印に数えない。顔をタップすると肌の色が目印になり、誰でも当てはまったため。
//     暗い段階の赤茶（髪・影）も目印にしない（DARK_BROWN）。
//   - fix round 1（顔のタップで相手が 16 人残った）:
//     ・青〜紺（BLUE）は明るさによらず目印にしない。山の端が青にかかる区分は削る（黒い服は照明で紺に写り、
//       審判・相手にも紺や青が多い。青・紺のユニフォームのチームは「同じ服」だけの判定になる）。
//     ・タップした所が胴体の高さでなければ（顔・脚）、周りではなく胴体全体から目印を取る。
//     ・取った目印は、タップした人自身の胴体に当てはまり、胴体の山がその中（±10 度）にあるものだけ使う。
//   - SMALL_PERSON_RATIO: 遠くの人の枠は背景や他人の脚が多く入るので、写真の高さの 10% 未満は常に隠す。
//
// ■ Task 11a（実機で、人が重なると「判別できません」と断られ、同じユニフォームでも同じ色と判定されないことが多かった）
//   - 押した所から色を取る（pickAtPoint）: 人の四角ではなく、押した所のまわりの正方形（POINT.patch）から目印を取る。
//     無ければ広い正方形（POINT.wide）から、写真全体に多い色（床・壁）を除いて探す。肌・床を押したら 'skin' / 'floor'。
//     目印が無い服（白・黒・灰）は 'plain' として今までの makePick → pickUse に回す。肌に近い色相の目印は押した所からは
//     取らない（顔の近くの指のずれで、肌の写る人がみな当てはまった）。押した人に当てはまらない目印も使わない。
//   - 判定を緩める（markThresholds）: 肌に近い色相（赤〜橙）から離れた目印は、量 A・割合 R の基準を MARK_RELAXED に
//     下げる。肌に近い色相の目印は今までの MARK_LEVELS のまま。
//   - 調整の記録: 正解つきの 6 枚の、1 倍と拡大した組 × GPU・CPU の 4 本で、自チームの各人を 1 人ずつ種にして数えた
//     （tools/eval-team.mjs・tools/eval.mjs）。他人 keep は 0 のまま。白・黒・灰が主なユニフォームの背中は、
//     ほかの子の胴体の目印が少なすぎて、色では見つけられない（画像の埋め込みも試したが見分けられなかった）。
import { HUE_NAMES, hueName } from './colornames.js';

// ---- 服の色の割合 ----
export const TORSO = { x0: 0.3, x1: 0.7, y0: 0.2, y1: 0.5, achromaWeight: 0.5 };
export const BODY = { x0: 0.2, x1: 0.8, y0: 0.25, y1: 0.95, achromaWeight: 1 };
export const SIG_BINS = 52;
export const CHROMA_S_MIN = 0.3;
export const CHROMA_V_MIN = 0.04;
export const SAT_SPLIT = 0.5;
export const VAL_SPLIT = 0.5;
const HUE_BINS = 12;
const ACHROMA_BINS = 4;
const SUBSAMPLE_PIXELS = 10000;           // これを超える画素数なら 2px おきに間引く

// ---- 目印の色（Task 6b で調整） ----
export const MARK_HUE_BINS = 36;
export const MARK_ZONE = { x0: 0.2, x1: 0.8, y0: 0.15, y1: 0.6 };
export const MARK_S_MIN = 0.3;
export const MARK_LEVELS = {
  bright: { vMin: 0.25, A: 0.035, R: 0.2 },
  dark: { vMin: 0.1, A: 0.05, R: 0.15 },
};
// 肌・髪・木の床の色相（SKIN の色相の範囲）から離れた目印の基準（Task 11a で緩めた）。同じユニフォームでも、背中向き・
// 黒が多い・床が多く入る子は目印の量が少なく、MARK_LEVELS の量 A に届かなかった。サンプル写真の他人の胴体では、
// 肌から離れた目印の色の量は多くても少しで、割合 R はずっと小さい（R がおもに他人を外す）。
// 肌に近い色相（赤〜橙）の目印は、肌・髪・床の反射で誰の胴体にも少しずつあるので、今までの MARK_LEVELS のまま
// 選んだ値: 4 本（1 倍・拡大 × GPU・CPU）の書き出しで、自チームの顔の点のまわりを押して取った目印すべてについて、
// 他人の teamScore の最大は 0.71（自チームの背中の柄の色が、別の色の服の他人の色相に近かった）。R 0.1 では 0.85、
// R 0.07 では指のずれで他人が残ったので採らない。R 0.15 は余裕が増えるが、自チームの見つけた数が拡大・CPU で 3 割減る。
// 人の四角から取る今までの方式（makePick）の種では、同じタップの範囲で他人の最大は 0.78（今までの基準では 0.62）
export const MARK_RELAXED = {
  bright: { A: 0.01, R: 0.12 },
  dark: { A: 0.01, R: 0.12 },
};
export function nearSkinHue(bins) {
  const c = binsCenter(bins);
  return c <= SKIN.hueMax || c >= SKIN.hueMin;
}
export function markThresholds(level, bins) {
  return nearSkinHue(bins) ? MARK_LEVELS[level] : MARK_RELAXED[level];
}
export const TAP_WINDOW = 0.5;
export const MARK_SPREAD = 0.25;
export const MARK_MAX_BINS = 5;
export const MARK_PEAK_MIN = 0.01;
export const MARK_TEACH_MIN = 0.08;
export const MARK_COMMON_MAX = 0.08;
export const BLUE = { from: 195, to: 260 };        // 目印にしない色相（度）。青〜紺
export const DARK_BROWN = { from: 340, to: 50 };   // 暗い段階で目印にしない色相（340〜360 度と 0〜50 度）
export const DARK_V = 0.2;                // 「黒」とみなす明度（目印＋黒の案で使う）
export const DARK_NEED = 0.25;            // 目印＋黒の案: 胴体の黒の割合の下限
// 「同じ服」とみなす割合の類似度。自チームの子を教えたとき相手側の最大は 0.77 だった。0.8 との差が小さいので、
// 自チームの残る数が変わらなかった 0.85 にした
export const SAME_SIM_MIN = 0.85;
export const SMALL_PERSON_RATIO = 0.1;    // 作業用画像の高さに対する人物枠の高さの比。これ未満は常に隠す

// ---- 服装の記憶（Task 6b で調整） ----
// 私服の人だけを、服（全身と胴体の割合）がどちらも十分に似た人に当てる。はっきりした色（ユニフォームらしい色）を
// 持つ人は覚えず、記憶で残しもしない。自チームの子を覚えさせると、床や黒の割合が似た相手選手まで残ったため
// 無彩色（白・灰・黒）が主な服（どちらかの全身の無彩色の割合が achromaMain 以上）は、似ているとみなす基準を厳しくする
// （設計メモ「無彩色が主な服装なら基準を厳しくする」。Task 6c: サンプル写真で黒が主なユニフォームの子を覚えさせると、
// ほかの写真の黒い服の審判・相手が全身 0.85〜0.88・胴体 0.70〜0.77 で当たり、自動でぼかさないになったため。
// サンプル 6 枚すべてを記憶元・当て先にした行列で、相手側に当たる最大の胴体 0.77 に対し 0.85 にした）
export const MEMORY = {
  bodyMin: 0.7, torsoMin: 0.7, teamlikeMax: 0.3, vividMax: 0.1,
  achromaMain: 0.45, achromaBodyMin: 0.8, achromaTorsoMin: 0.85,
};
export const VIVID = { vMin: 0.3, sMin: 0.5 };   // 「はっきりした色」: 写真全体に多い色を差し引いて数える

// ---------------------------------------------------------------------------
// 服の色の割合

function addPixel(hist, r, g, b, achromaWeight) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const v = max / 255, s = max === 0 ? 0 : d / max;
  if (s < CHROMA_S_MIN || v < CHROMA_V_MIN) {
    hist[HUE_BINS * 4 + Math.min(ACHROMA_BINS - 1, Math.floor(v * ACHROMA_BINS))] += achromaWeight;
    return achromaWeight;
  }
  const h = hue6(r, g, b, max, d);
  const sv = (s >= SAT_SPLIT ? 1 : 0) * 2 + (v >= VAL_SPLIT ? 1 : 0);
  const c = (h / 6) * HUE_BINS - 0.5;          // 区分の中心を整数に合わせた位置
  const lo = Math.floor(c), f = c - lo;
  hist[(((lo % HUE_BINS) + HUE_BINS) % HUE_BINS) * 4 + sv] += 1 - f;
  hist[((lo + 1) % HUE_BINS) * 4 + sv] += f;
  return 1;
}

// 色相（0〜6）
function hue6(r, g, b, max, d) {
  if (max === r) return ((g - b) / d + 6) % 6;
  if (max === g) return (b - r) / d + 2;
  return (r - g) / d + 4;
}

function zoneBounds(img, rect, zone) {
  const x0 = Math.max(0, Math.floor(rect.x + rect.w * zone.x0));
  const x1 = Math.min(img.width, Math.ceil(rect.x + rect.w * zone.x1));
  const y0 = Math.max(0, Math.floor(rect.y + rect.h * zone.y0));
  const y1 = Math.min(img.height, Math.ceil(rect.y + rect.h * zone.y1));
  return { x0, x1, y0, y1 };
}

export function colorSignature(img, rect, zone = TORSO) {
  const { data, width } = img;
  const achromaWeight = zone.achromaWeight ?? 1;
  const { x0, x1, y0, y1 } = zoneBounds(img, rect, zone);
  const step = Math.max(0, x1 - x0) * Math.max(0, y1 - y0) > SUBSAMPLE_PIXELS ? 2 : 1;
  const hist = new Array(SIG_BINS).fill(0);
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      n += addPixel(hist, data[i], data[i + 1], data[i + 2], achromaWeight);
    }
  }
  return n === 0 ? hist : hist.map((c) => c / n);
}

export function similarity(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]);
  return s;
}

export function isSmall(rect, imageHeight) {
  return rect.h < imageHeight * SMALL_PERSON_RATIO;
}

// 特徴のうち無彩色（白・灰・黒）の区分の合計
export function achromaticMass(sig) {
  let m = 0;
  for (let i = HUE_BINS * 4; i < SIG_BINS; i++) m += sig[i];
  return m;
}

// ---------------------------------------------------------------------------
// 目印の色

const ALL = { x0: 0, x1: 1, y0: 0, y1: 1 };

// 肌・木の床らしい画素（赤〜橙の、彩度がほどほどで明るい画素）。顔や腕をタップしたときに肌の色を目印にすると、
// 誰でも当てはまってしまうので数えない。赤・橙のユニフォームは彩度が高いので数える
export const SKIN = { hueMax: 50, hueMin: 340, sMax: 0.6, vMin: 0.35 };
function isSkinLike(h6, s, v) {
  const deg = h6 * 60;
  return (deg <= SKIN.hueMax || deg >= SKIN.hueMin) && s < SKIN.sMax && v >= SKIN.vMin;
}

// 色相ヒストグラム（MARK_HUE_BINS 区分。範囲の全画素数で割る）と、明度 DARK_V 未満の画素の割合。
// step を省略すると、画素が多いときだけ 2px おきに間引く
export function hueHistogram(img, rect, zone, vMin, sMin = MARK_S_MIN, step = 0) {
  const { data, width } = img;
  const { x0, x1, y0, y1 } = zoneBounds(img, rect, zone);
  const st = step || (Math.max(0, x1 - x0) * Math.max(0, y1 - y0) > SUBSAMPLE_PIXELS ? 2 : 1);
  const h = new Array(MARK_HUE_BINS).fill(0);
  let n = 0, dark = 0;
  for (let y = y0; y < y1; y += st) {
    for (let x = x0; x < x1; x += st) {
      const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b), v = max / 255, s = max === 0 ? 0 : d / max;
      n++;
      if (v < DARK_V) dark++;
      if (v < vMin || s < sMin) continue;
      const h6 = hue6(r, g, b, max, d);
      if (isSkinLike(h6, s, v)) continue;
      const c = (h6 / 6) * MARK_HUE_BINS - 0.5;
      const lo = Math.floor(c), f = c - lo;
      h[((lo % MARK_HUE_BINS) + MARK_HUE_BINS) % MARK_HUE_BINS] += 1 - f;
      h[(lo + 1) % MARK_HUE_BINS] += f;
    }
  }
  return { hue: n === 0 ? h : h.map((c) => c / n), darkFrac: n === 0 ? 0 : dark / n };
}

// 写真全体の色相ヒストグラム（4px おき）。目印にしない「よくある色」と、はっきりした色の数え方に使う
export function sceneFeatures(img) {
  const whole = { x: 0, y: 0, w: img.width, h: img.height };
  return {
    bright: hueHistogram(img, whole, ALL, MARK_LEVELS.bright.vMin, MARK_S_MIN, 4).hue,
    dark: hueHistogram(img, whole, ALL, MARK_LEVELS.dark.vMin, MARK_S_MIN, 4).hue,
    vivid: hueHistogram(img, whole, ALL, VIVID.vMin, VIVID.sMin, 4).hue,
  };
}

// 人物 1 人の目印の特徴（段階ごとの色相ヒストグラムと黒の割合）
export function markFeatures(img, rect) {
  const b = hueHistogram(img, rect, MARK_ZONE, MARK_LEVELS.bright.vMin);
  const d = hueHistogram(img, rect, MARK_ZONE, MARK_LEVELS.dark.vMin);
  return { bright: b.hue, dark: d.hue, darkFrac: b.darkFrac };
}

// 色相ヒストグラムの山（最も多い区分と、その MARK_SPREAD 倍以上ある隣の区分）。bg があれば bg を差し引いてから
export function hueRange(hue, bg = null, peakMin = MARK_PEAK_MIN) {
  const N = MARK_HUE_BINS;
  const h = bg ? hue.map((v, i) => Math.max(0, v - bg[i])) : hue;
  const sm = h.map((_, i) => h[(i + N - 1) % N] * 0.25 + h[i] * 0.5 + h[(i + 1) % N] * 0.25);
  let peak = 0;
  for (let i = 1; i < N; i++) if (sm[i] > sm[peak]) peak = i;
  if (sm[peak] <= peakMin) return [];
  const bins = [peak];
  let l = peak, r = peak;
  while (bins.length < MARK_MAX_BINS && sm[(l + N - 1) % N] >= MARK_SPREAD * sm[peak]) { l = (l + N - 1) % N; bins.push(l); }
  while (bins.length < MARK_MAX_BINS && sm[(r + 1) % N] >= MARK_SPREAD * sm[peak]) { r = (r + 1) % N; bins.push(r); }
  return bins.sort((a, b) => a - b);
}

export function markAmount(hue, bins) {
  let mark = 0, chroma = 0;
  for (let i = 0; i < hue.length; i++) chroma += hue[i];
  for (const b of bins) mark += hue[b];
  return { mark, chroma, ratio: chroma > 0 ? mark / chroma : 0 };
}

// はっきりした色（ユニフォームらしい色）の量。写真全体に多い色（床・壁）を差し引いた山の量
export function vividness(img, rect, sceneVivid) {
  const h = hueHistogram(img, rect, MARK_ZONE, VIVID.vMin, VIVID.sMin).hue;
  const bins = hueRange(h, sceneVivid, 0);
  return bins.length ? markAmount(h, bins).mark : 0;
}

export function tapWindow(rect, x, y) {
  const s = rect.w * TAP_WINDOW;
  const x0 = Math.max(rect.x, x - s / 2), y0 = Math.max(rect.y, y - s / 2);
  const x1 = Math.min(rect.x + rect.w, x + s / 2), y1 = Math.min(rect.y + rect.h, y + s / 2);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

function markAt(img, win, level, scene) {
  return markFromHue(hueHistogram(img, win, ALL, MARK_LEVELS[level].vMin).hue, level, scene);
}

function markFromHue(h, level, scene, teachMin = MARK_TEACH_MIN) {
  const inBlue = (b) => { const c = (b + 0.5) * 360 / MARK_HUE_BINS; return c >= BLUE.from && c < BLUE.to; };
  const range = hueRange(h);
  if (!range.length) return null;
  // 山そのもの（最も多い区分）が青〜紺なら目印にしない。山の端だけが青〜紺にかかるなら、その区分を削る
  // （青に近い色の山が照明で 200 度台まで広がると、黒・紺・青の服が当てはまるため）。山が藍色のとき、削った残りの
  // 紫の肩を目印にしないよう、山で判断する（fix round 2）
  const peak = range.reduce((a, b) => (h[b] > h[a] ? b : a), range[0]);
  if (inBlue(peak)) return null;
  const bins = range.filter((b) => !inBlue(b));
  if (!bins.length) return null;
  // 青〜紺は（明るさの段階によらず）目印にしない。体育館の照明では黒い服が紺に写り、審判・相手にも
  // 紺や青の服が多いため（顔をタップしたとき、後ろの青いマットや青い服の人から目印を取って 16 人残った。fix round 1）。
  // 暗い段階の赤〜茶も目印にしない（髪や肌・床の影は暗い赤茶に写り、誰でも当てはまる）
  const c = binsCenter(bins);
  if (c >= BLUE.from && c < BLUE.to) return null;
  if (level === 'dark' && (c >= DARK_BROWN.from || c < DARK_BROWN.to)) return null;
  if (bins.reduce((a, b) => a + scene[level][b], 0) > MARK_COMMON_MAX) return null;   // 床・壁など写真に多い色
  if (markAmount(h, bins).mark < teachMin) return null;
  return bins;
}

// 人物の、その段階の色相ヒストグラムで最も多い区分（有彩色が無ければ -1）
export function dominantBin(hue) {
  let best = -1, v = 0;
  for (let i = 0; i < hue.length; i++) if (hue[i] > v) { v = hue[i]; best = i; }
  return best;
}

// 目印が、その人自身の胴体に当てはまるか（量・割合が基準以上で、胴体で最も多い色が目印の中にある）
function markFits(person, bins, level) {
  if (!person.mark) return false;
  // 今までの基準のまま（Task 11a で緩めたのは判定 pickScore だけ。ここを緩めると、重なった枠で取った目印が「目印あり」に
  // なって pickUse の重なりの確かめを通らなくなる。緩めても断られる数は変わらなかった）
  const th = MARK_LEVELS[level];
  const m = markAmount(person.mark[level], bins);
  return m.mark >= th.A && m.ratio >= th.R && nearBins(dominantBin(person.mark[level]), bins);
}

// 区分 d が目印の区分と 1 区分（10 度）以内か（照明の青みで山が隣の区分に寄ることがあるため）
function nearBins(d, bins) {
  if (d < 0) return false;
  const N = MARK_HUE_BINS;
  return [d, (d + 1) % N, (d + N - 1) % N].some((b) => bins.includes(b));
}

// タップされた人から「教えた子」を作る。img は画素、rect・x・y はその画素の座標（設定画面では表示用の縮小の画素。
// render.js の makePreview。評価も同じ previewImageOf の画素を使う）。
// person: { torsoSig, mark }（検出の結果）。scene: sceneFeatures の結果（作業用画像から求めたもの）
// 戻り値 { sig, bins: number[] | null, level: 'bright' | 'dark' | null, darkFrac }
// 目印は、タップした所が胴体の高さならその周り、そうでなければ（顔・脚）胴体全体から、bright → dark の順に探す。
// 顔の高さの周りには後ろの人や壁が写るため（fix round 1）。取った目印は、タップした人自身の胴体に
// 当てはまるもの（胴体で最も多い色を含む）だけを使う
export function makePick(img, rect, x, y, person, scene) {
  const win = tapWindow(rect, x, y);
  const relY = rect.h > 0 ? (y - rect.y) / rect.h : 0;
  const relX = rect.w > 0 ? (x - rect.x) / rect.w : 0.5;
  const onTorso = relY >= MARK_ZONE.y0 && relY <= MARK_ZONE.y1;
  const tries = [];
  if (onTorso && win.w > 0 && win.h > 0) {
    tries.push(['bright', () => markAt(img, win, 'bright', scene)], ['dark', () => markAt(img, win, 'dark', scene)]);
  }
  if (person.mark) {
    tries.push(['bright', () => markFromHue(person.mark.bright, 'bright', scene)], ['dark', () => markFromHue(person.mark.dark, 'dark', scene)]);
  }
  let bins = null, level = null;
  for (const [lv, f] of tries) {
    const b = f();
    if (b && markFits(person, b, lv)) { bins = b; level = lv; break; }
  }
  return {
    sig: [...person.torsoSig],
    bins,
    level,
    darkFrac: person.mark?.darkFrac ?? 0,
    // タップした所（枠の左・上から何割か）。見分けに使えるかの判定（candidates.js の pickUse）に使う。
    // 端末には保存しない（settings.js が捨てる）
    tapRelX: relX,
    tapRelY: relY,
  };
}

// ---------------------------------------------------------------------------
// 押した所から色を取る（Task 11a）

// 値（Task 11a で調整）
//   patch: 押した所のまわりの正方形の一辺（画像の長辺に対する比）。人の四角は使わない（重なりに左右されない）
//   wide: 押した所に目印が無いとき（黒い服の地の所を押したなど）、目印を探す正方形の一辺（patch の倍）
//   bareMax: 押した所の正方形で、肌らしい画素か写真全体に多い色（床・壁）の画素がこれ以上なら、服を押していないとして断る
//            （人の頭の高さ headY より上なら 'skin'、それ以外は 'floor'）
//   common: 写真全体の色相のうち、この割合を超える区分を「写真に多い色」とみなす（目印を探すときに除く）。
//           サンプル写真の床・壁は 1 区分 0.1〜0.35。手前に大きく写ったユニフォームを床とみなさないよう、目印の
//           MARK_COMMON_MAX と同じ 0.08 にした（0.02〜0.08 で自チームの見つけた数・他人 keep はほぼ同じ）
//   wideTeachMin: 広い正方形で目印とみなす量の下限（正方形の画素に対する割合）
//   fit: 取った目印が、押した所の人に当てはまるものだけを使う
export const POINT = { patch: 0.03, wide: 3, bareMax: 0.5, headY: 0.2, common: 0.08, wideTeachMin: 0.03, fit: true };

function squareAt(img, x, y, mul = 1) {
  const s = Math.max(4, Math.round(Math.max(img.width, img.height) * POINT.patch * mul));
  return { x: Math.round(x - s / 2), y: Math.round(y - s / 2), w: s, h: s };
}

// 正方形の中の、服ではなさそうな画素（肌らしい画素か、写真全体に多い色の画素）の割合。体育館の木の床は肌と同じ
// 色相に写るので、色だけでは肌と床を分けない（どちらも「服を押していない」）
function bareShare(img, rect, common) {
  const { data, width } = img;
  const { x0, x1, y0, y1 } = zoneBounds(img, rect, ALL);
  let n = 0, bare = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b), v = max / 255, s = max === 0 ? 0 : d / max;
      n++;
      if (d === 0) continue;
      const h6 = hue6(r, g, b, max, d);
      if ((s >= 0.15 && isSkinLike(h6, s, v)) ||
        (s >= MARK_S_MIN && v >= MARK_LEVELS.dark.vMin && common[Math.floor(h6 / 6 * MARK_HUE_BINS) % MARK_HUE_BINS])) bare++;
    }
  }
  return n ? bare / n : 0;
}

// 押した所 (x, y)（img の画素。設定画面の表示用の縮小）のまわりの服の色から「教えた子」を作る。
// scene: sceneFeatures の結果（無ければ null）。person: 押した所の人（candidates.js の tapTarget。無ければ null）。
// 戻り値 { reason, pick }:
//   'ok'      目印（服の目立つ色）が取れた。pick の形は makePick と同じ（端末に保存できる sig・bins・level・darkFrac。
//             sig・darkFrac は person があればその人の胴体のもの）
//   'plain'   押した所のまわりに目印が無い（白・黒・灰の服など）。pick は bins なし。呼び出し側は
//             今までの人の四角から取る方式（makePick・pickUse）に回す
//   'skin' / 'floor' / 'outside'  肌・床や壁（写真全体に多い色）・写真の外。pick は null
// 目印は押した所の正方形から取り、無ければ広い正方形から（写真に多い色を除いて）探す。person があれば、取った目印が
// その人の胴体に当てはまる（その色のチームの判定で person が残る）ものだけを使う（隣の人の服の色を取らないため）
export function pickAtPoint(img, x, y, scene = null, person = null) {
  if (!(x >= 0 && y >= 0 && x < img.width && y < img.height)) return { reason: 'outside', pick: null };
  const rect = squareAt(img, x, y);
  const sc = scene ?? { bright: new Array(MARK_HUE_BINS).fill(0), dark: new Array(MARK_HUE_BINS).fill(0) };
  const common = { bright: sc.bright.map((v) => v > POINT.common), dark: sc.dark.map((v) => v > POINT.common) };
  if (bareShare(img, rect, common.dark) >= POINT.bareMax) {
    // 肌か床か（知らせの文言を分けるため）は、押した所が人の頭の高さかで決める
    const head = person && person.rect.h > 0 && (y - person.rect.y) / person.rect.h < POINT.headY;
    return { reason: head ? 'skin' : 'floor', pick: null };
  }
  // 服の割合（sig）と黒の割合は、人がいればその人の胴体のもの（makePick と同じ）。「同じ服だけ」「目印＋黒」の案は
  // 胴体どうしで比べる（押した所の小さな正方形の黒だけで比べると、黒い服の人がみな「同じ服」になる）
  const darkFrac = person?.mark ? person.mark.darkFrac : hueHistogram(img, rect, ALL, MARK_LEVELS.bright.vMin).darkFrac;
  const sig = person?.torsoSig ? [...person.torsoSig] : colorSignature(img, rect, { ...ALL, achromaWeight: TORSO.achromaWeight });
  // 肌に近い色相（赤〜橙）の目印は、押した所からは取らない（顔・腕・膝の近くを押すと、肌の影・唇・髪の赤茶が目印になり、
  // 肌の写る人がみな当てはまった。サンプル写真の指のずれで確かめた）。赤・橙のユニフォームは 'plain' として、
  // 今までの人の四角から取る方式に回す
  const fits = (bins, level) => !nearSkinHue(bins) &&
    (!POINT.fit || !person || pickScore(person, { sig, bins, level, darkFrac }, 'mark') >= 1);
  for (const lv of ['bright', 'dark']) {
    const b = markAt(img, rect, lv, sc);
    if (b && fits(b, lv)) return { reason: 'ok', pick: { sig, bins: b, level: lv, darkFrac } };
  }
  // 広く探すのは、押した所が人の胴体の高さ（MARK_ZONE）のときだけ。頭の近くでは、後ろの壁・カーテンや隣の人の色を
  // 拾った（サンプル写真の指のずれで、頭の上を押すとカーテンの色の端が目印になり、他人の teamScore が 0.85 になった）
  const relY = person && person.rect.h > 0 ? (y - person.rect.y) / person.rect.h : -1;
  if (POINT.wide > 1 && relY >= MARK_ZONE.y0 && relY <= MARK_ZONE.y1) {
    const wide = squareAt(img, x, y, POINT.wide);
    for (const lv of ['bright', 'dark']) {
      const h = hueHistogram(img, wide, ALL, MARK_LEVELS[lv].vMin).hue.map((v, i) => (common[lv][i] ? 0 : v));
      const b = markFromHue(h, lv, sc, POINT.wideTeachMin);
      if (b && fits(b, lv)) return { reason: 'ok', pick: { sig, bins: b, level: lv, darkFrac } };
    }
  }
  return { reason: 'plain', pick: { sig, bins: null, level: null, darkFrac } };
}

// ---------------------------------------------------------------------------
// チームの判定
// team = { picks: [pick], rule: 'mark' | 'markDark' | 'same' }
//   rule: 'mark' = 目印の色、'markDark' = 目印の色＋黒（黒の割合も要る）、'same' = タップした子と同じ服だけ

export const RULES = ['mark', 'markDark', 'same'];

// 教えた子 1 人について、どれだけ当てはまるか（1 以上で当てはまる）
function pickScore(person, pick, rule, strict = false) {
  if (rule === 'same' || !pick.bins) return person.torsoSig ? similarity(person.torsoSig, pick.sig) / SAME_SIM_MIN : 0;
  if (!person.mark) return 0;
  const th = strict ? MARK_LEVELS[pick.level] : markThresholds(pick.level, pick.bins);
  const m = markAmount(person.mark[pick.level], pick.bins);
  let s = Math.min(m.mark / th.A, m.ratio / th.R);
  // 当てはめる人の側で「胴体で最も多い色が目印の中にあること」も求めると、薄い青灰色の服は外れるが、照明の青みで
  // 山が青の近くに寄る自チームの子も外れた（サンプル写真で 8/12 → 4/12）。薄い青灰色の服は、目印から青の区分を
  // 削ったことで当てはまらなくなった（その服の人で 0.108 → 0.007）ので、ここでは求めない（fix round 1）
  if (rule === 'markDark') s = Math.min(s, person.mark.darkFrac / DARK_NEED);
  return s;
}

// チームの色にどれだけ近いか（1 以上でチームの色に当てはまる）。表示・記憶の判断用。未設定は null。
// strict: 緩めた基準（MARK_RELAXED）を使わず、今までの MARK_LEVELS で見る。顔の下の服の色（faces.js の faceClass）は
// これを使う（顔の下の狭い範囲は他人の服の小さな柄でも割合が上がり、緩めた基準では囲んで残した範囲の他人の顔を守って
// 見せた。Task 11a の評価の不変 1）
export function teamScore(person, team, { strict = false } = {}) {
  if (!team || team.picks.length === 0) return null;
  return Math.max(0, ...team.picks.map((p) => pickScore(person, p, team.rule, strict)));
}

// 'keep' / 'hide'。小さい人物・未設定は隠す
export function decide(person, team, imageHeight) {
  if (isSmall(person.rect, imageHeight)) return 'hide';
  const s = teamScore(person, team);
  return s !== null && s >= 1 ? 'keep' : 'hide';
}

// 検出結果 det（rect, small, torsoSig, bodySig, mark, vivid）を判定つきの人物にする
export function toPerson(det, team, imageHeight) {
  return {
    rect: det.rect,
    small: det.small,
    torsoSig: det.torsoSig,
    bodySig: det.bodySig,
    mark: det.mark ?? null,
    vivid: det.vivid ?? 0,
    teamScore: teamScore(det, team),
    decision: decide(det, team, imageHeight),
  };
}

// ---------------------------------------------------------------------------
// 服装の記憶

// 覚えてよい人: 私服らしい（チームの色に近くない・はっきりした色を持たない）人
export function rememberable(person) {
  return (person.teamScore ?? 0) < MEMORY.teamlikeMax && (person.vivid ?? 0) < MEMORY.vividMax;
}

// 覚えた服 mem（{ body, torso }）に、人物が当てはまるか。どちらかの服が無彩色が主なら基準を厳しくする
// （黒・白・灰の服は審判・相手スタッフ・観客にも多いため。覚えた側・当てる側のどちらで見ても同じ結果になるようにする）
export function memoryMatches(person, mem) {
  if (!person.bodySig || !person.torsoSig) return false;
  if ((person.vivid ?? 0) >= MEMORY.vividMax) return false;
  const achroma = Math.max(achromaticMass(person.bodySig), achromaticMass(mem.body)) >= MEMORY.achromaMain;
  const bodyMin = achroma ? MEMORY.achromaBodyMin : MEMORY.bodyMin;
  const torsoMin = achroma ? MEMORY.achromaTorsoMin : MEMORY.torsoMin;
  return similarity(person.bodySig, mem.body) >= bodyMin && similarity(person.torsoSig, mem.torso) >= torsoMin;
}

// ---------------------------------------------------------------------------
// 色の名前（今は単体テストと評価の確かめだけが使う。候補の画面はなくした）。表は js/colornames.js（呼び出し側を変えないよう、
// 表はここからも出す。hueName の出し直しは最終レビュー M4 でやめた。使うときは colornames.js から）
export { HUE_NAMES };

// 目印の色相区分の中心（度）。区分は連続している（0 と 35 をまたぐこともある）
export function binsCenter(bins) {
  let x = 0, y = 0;
  for (const b of bins) {
    const a = ((b + 0.5) * 360 / MARK_HUE_BINS) * Math.PI / 180;
    x += Math.cos(a); y += Math.sin(a);
  }
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

export function pickColorName(pick) {
  return pick.bins ? hueName(binsCenter(pick.bins), pick.level) : null;
}
