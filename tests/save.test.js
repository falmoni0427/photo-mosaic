import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseSaveMethod, outputName, saveBlob } from '../js/save.js';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

// Node 24 の navigator は読み取り専用のため、defineProperty で差し替える
function setNavigator(value) {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}
globalThis.File = class { constructor(parts, name, opts) { this.name = name; this.type = opts.type; } };

test('iPhone は共有、Android はダウンロード、共有非対応はダウンロード', () => {
  assert.equal(chooseSaveMethod(IOS, true), 'share');
  assert.equal(chooseSaveMethod(ANDROID, true), 'download');
  assert.equal(chooseSaveMethod(IOS, false), 'download');
});
test('出力ファイル名', () => {
  assert.equal(outputName('DSC_1234.JPG'), 'DSC_1234_ぼかし.jpg');
  assert.equal(outputName('photo.jpeg'), 'photo_ぼかし.jpg');
  assert.equal(outputName('noext'), 'noext_ぼかし.jpg');
  assert.equal(outputName(''), '写真_ぼかし.jpg');
});
test('共有シートを閉じたら cancelled を返し、例外にしない', async () => {
  setNavigator({ userAgent: IOS, canShare: () => true, share: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; } });
  assert.equal(await saveBlob({ type: 'image/jpeg' }, 'a.jpg'), 'cancelled');
});
test('共有できたら shared を返し、ファイル名と種類を渡す', async () => {
  let got = null;
  setNavigator({ userAgent: IOS, canShare: () => true, share: async (data) => { got = data; } });
  assert.equal(await saveBlob({ type: 'image/jpeg' }, 'b.jpg'), 'shared');
  assert.equal(got.files[0].name, 'b.jpg');
  assert.equal(got.files[0].type, 'image/jpeg');
});
test('共有の AbortError 以外の失敗は呼び出し側に伝える（押し直してもらうため）', async () => {
  setNavigator({ userAgent: IOS, canShare: () => true, share: async () => { const e = new Error('y'); e.name = 'NotAllowedError'; throw e; } });
  await assert.rejects(saveBlob({ type: 'image/jpeg' }, 'c.jpg'), { name: 'NotAllowedError' });
});
test('ダウンロードではリンクを押して downloaded を返す', async () => {
  setNavigator({ userAgent: ANDROID, canShare: () => true, share: async () => { throw new Error('使わない'); } });
  const clicked = [];
  const prevDoc = globalThis.document, prevURL = globalThis.URL;
  globalThis.document = {
    createElement: () => ({ click() { clicked.push({ href: this.href, download: this.download }); }, remove() {} }),
    body: { append() {} },
  };
  globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  try {
    assert.equal(await saveBlob({ type: 'image/jpeg' }, 'd.jpg'), 'downloaded');
    assert.deepEqual(clicked, [{ href: 'blob:x', download: 'd.jpg' }]);
  } finally {
    globalThis.document = prevDoc;
    globalThis.URL = prevURL;
  }
});
