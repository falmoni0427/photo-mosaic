import test from 'node:test';
import assert from 'node:assert/strict';
import { jpegSize } from '../js/render.js';

// 大きい写真を縮めながら読むために、画素を読まずに寸法と向きを知る（最終レビュー M6）。合成した JPEG の先頭だけで確かめる
const u16 = (n) => [(n >> 8) & 255, n & 255];
const seg = (marker, body) => [0xff, marker, ...u16(body.length + 2), ...body];
const sof = (w, h) => seg(0xc0, [8, ...u16(h), ...u16(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
function exif(orient, le = false) {
  const w16 = (n) => (le ? [n & 255, (n >> 8) & 255] : u16(n));
  const w32 = (n) => (le ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255] : [...u16(n >>> 16), ...u16(n & 0xffff)]);
  const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...w16(42), ...w32(8), ...w16(1), ...w16(0x0112), ...w16(3), ...w32(1), ...w16(orient), 0, 0, ...w32(0)];
  return seg(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]);
}
const xmp = seg(0xe1, [...Buffer.from('http://ns.adobe.com/xap/1.0/\0'), 1, 2, 3]);
const jpeg = (...parts) => new Blob([new Uint8Array([0xff, 0xd8, ...parts.flat(), 0xff, 0xda, 0, 2, 0xff, 0xd9])]);

test('jpegSize: SOF の幅・高さと、EXIF の Orientation（5〜8 は幅と高さを入れ替える）。JPEG でなければ null', async () => {
  assert.deepEqual(await jpegSize(jpeg(sof(8064, 6048))), { w: 8064, h: 6048 });
  assert.deepEqual(await jpegSize(jpeg(exif(6), sof(8064, 6048))), { w: 6048, h: 8064 });
  assert.deepEqual(await jpegSize(jpeg(exif(8, true), sof(8064, 6048))), { w: 6048, h: 8064 }, 'リトルエンディアン');
  assert.deepEqual(await jpegSize(jpeg(exif(3), sof(8064, 6048))), { w: 8064, h: 6048 }, '180 度は入れ替えない');
  // XMP（同じ APP1）が先にあっても、後の Exif の向きを使う
  assert.deepEqual(await jpegSize(jpeg(xmp, exif(6), sof(4000, 3000))), { w: 3000, h: 4000 });
  assert.equal(await jpegSize(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])])), null, 'PNG');
  assert.equal(await jpegSize(jpeg(exif(6))), null, 'SOF が無い');
});
