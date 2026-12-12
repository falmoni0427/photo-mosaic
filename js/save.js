// 仕上がった写真の保存。iPhone は共有シート（「画像を保存」で写真アプリに入る）、
// Android と共有非対応の環境はダウンロード（Android はギャラリーに出る。共有シートに保存の項目が無い機種があるため）。

const REVOKE_MS = 60_000;

export function chooseSaveMethod(userAgent, canShareFiles) {
  if (/Android/i.test(userAgent ?? '')) return 'download';
  return canShareFiles ? 'share' : 'download';
}

// photo.JPG → photo_ぼかし.jpg（拡張子を外して「_ぼかし.jpg」を付ける。書き出しは常に JPEG）
export function outputName(originalName) {
  const base = (originalName ?? '').replace(/\.[^./\\]+$/, '') || '写真';
  return `${base}_ぼかし.jpg`;
}

function canShareFiles(file) {
  const nav = globalThis.navigator;
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに消すと保存が始まる前に URL が無効になる端末があるので、少し待ってから手放す
  const t = setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
  t?.unref?.();
}

// 共有シートを閉じた（AbortError）ときは 'cancelled'。それ以外の共有の失敗（ボタンを押してから時間が
// 経ちすぎた NotAllowedError など）は投げる。呼び出し側で「もう一度押す」ボタンを出すため
export async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
  const method = chooseSaveMethod(globalThis.navigator?.userAgent, canShareFiles(file));
  if (method === 'share') {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  download(blob, name);
  return 'downloaded';
}
