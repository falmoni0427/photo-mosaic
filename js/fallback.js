// GPU で作った検出器が使えないときに CPU に切り替える骨組み。人の検出と顔の検出（detector.js）で共通にする。
// MediaPipe・DOM に依存しない（作る関数・試す関数を受け取る）ので、node のテストで GPU の失敗を確かめられる。
import { yieldTask } from './timing.js';

// 検出器を delegate（'GPU' | 'CPU'）で作り、試しに 1 回検出（probe）してから使う。GPU で作れない端末や、作れても
// 最初の検出で失敗する端末があるため。first で失敗したら CPU で作り直す。CPU でも失敗したら例外
// （呼び出し側で、人の検出なら読み込みの失敗、顔の検出なら顔の守りなしとして扱う）。
// create(delegate) は検出器（close() を持つ）を返す。戻り値 { detector, delegate }
export async function createWithFallback(create, probe, first, label) {
  const attempt = async (delegate) => {
    let det = null;
    try {
      await yieldTask();
      det = await create(delegate);
      await yieldTask();
      probe(det);
      return det;
    } catch (e) {
      if (det) det.close();
      if (delegate === 'CPU') throw e;
      console.warn(`detector: ${label}を ${delegate} で作れないため CPU で作り直す`, e);
      return null;
    }
  };
  const det = await attempt(first);
  if (det) return { detector: det, delegate: first };
  return { detector: await attempt('CPU'), delegate: 'CPU' };
}

// 検出を 1 回行う（run は同期の処理）。GPU が途中で使えなくなったら（コンテキスト喪失など）、CPU で作り直して続ける。
// holder[key] が検出器、holder[delegateKey] がその delegate。CPU での失敗はそのまま例外
export async function runWithFallback(holder, key, delegateKey, create, run, label) {
  try {
    return run(holder[key]);
  } catch (e) {
    if (holder[delegateKey] === 'CPU') throw e;
    console.warn(`detector: GPU での${label}に失敗したため CPU に切り替える`, e);
    holder[key].close();
    holder[key] = null;   // 作り直しに失敗しても、閉じた検出器を使い続けないように
    holder[key] = await create('CPU');
    holder[delegateKey] = 'CPU';
    return run(holder[key]);
  }
}
