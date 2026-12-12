// 服装の記憶（その回に選んだ写真の間だけ。端末には保存しない）。DOM に依存しない。
// ※ アプリでは使っていない（Task 9 で監督・コーチの服の記憶をやめた。人のタップの切り替えが無くなり、× で覚えると
//   似た服の相手や観客がほかの写真でぼけなくなるため）。評価（dev/evalcore.js の記憶の行列）と単体テストだけが使う。
// 以下は使っていたときの説明:
// 私服の人（監督・コーチ・保護者など。アプリは見分けられない）を利用者がタップで「ぼかさない」にしたら、
// その人の服（全身と胴体の割合）を覚え、ほかの写真で服がどちらも十分に似た人を自動でぼかさない。
// memory は Map: `${photoId}:${regionId}` → { photoId, regionId, body, torso }。操作ごとに新しい Map を返す。
//
// 条件（Task 6b。サンプルで自チームのどの子・どの大人を覚えさせても相手側が 1 人も自動で残らないように決めた）:
//   - 覚えるのは私服らしい人だけ: チームの色に近い人（teamScore が MEMORY.teamlikeMax 以上）と、
//     はっきりした色（ユニフォームらしい色）を持つ人は覚えない。別柄のユニフォームの子を覚えると、
//     床や黒の割合が似た相手選手まで残ったため。
//   - 当てるのも私服らしい人だけ（はっきりした色を持つ人には当てない）。全身と胴体の両方が似ていること。
import { rememberable, memoryMatches } from './classify.js';
import { applyRemembered } from './editor.js';

const keyOf = (photoId, regionId) => `${photoId}:${regionId}`;

// タップで「ぼかす→ぼかさない」にする直前の region を渡す。
// 小さい人物は枠に背景が多く入り、似た服の判定が当てにならないので覚えない
export function shouldRemember(region) {
  return region.kind === 'person' && region.hide && !region.small && !!region.bodySig && !!region.torsoSig &&
    rememberable(region);
}

export function remember(memory, photoId, region) {
  const next = new Map(memory);
  next.set(keyOf(photoId, region.id), { photoId, regionId: region.id, body: region.bodySig, torso: region.torsoSig });
  return next;
}

// その写真で、いま「ぼかさない」でない人（ぼかすに戻した・取り消しで戻った・枠が消えた）の記憶を外す。
// 既に自動でぼかさないにしたほかの写真の人は戻さない（保存前の確認で拾う）
export function pruneMemory(memory, photoId, state) {
  let next = null;
  for (const [k, m] of memory) {
    if (m.photoId !== photoId) continue;
    const r = state.regions.find((x) => x.id === m.regionId);
    if (r && r.kind === 'person' && !r.hide) continue;
    next ??= new Map(memory);
    next.delete(k);
  }
  return next ?? memory;
}

export function memoryEntries(memory) {
  return [...memory.values()];
}

// 全写真に記憶を当てる。states の null（まだ人を見つけていない写真）はそのまま
export function applyMemory(states, memory) {
  if (memory.size === 0) return states;
  const mems = memoryEntries(memory);
  const matches = (r) => mems.some((m) => memoryMatches(r, m));
  return states.map((s) => (s ? applyRemembered(s, matches) : s));
}
