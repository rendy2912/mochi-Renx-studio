import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertFrame, packPages, binarize, toLuma, rgb565, resizeToCanvas, toCArrayBody, assertFrame } from '../src/image.js';
import { fromFn, solid } from './helpers.js';

test('packPages: bit0 is the top row of each 8-row page, one byte per column', () => {
  // 8x16 image: column 0 has only row 0 lit; column 1 has only row 7; column 2 has row 8 (second page, bit 0)
  const w = 8, h = 16; const bits = new Uint8Array(w * h);
  bits[0 * w + 0] = 1; bits[7 * w + 1] = 1; bits[8 * w + 2] = 1; bits[15 * w + 7] = 1;
  const out = packPages(bits, w, h);
  assert.equal(out.length, 16);
  assert.equal(out[0], 0x01); assert.equal(out[1], 0x80);
  assert.equal(out[8 + 2], 0x01); assert.equal(out[8 + 7], 0x80);
  assert.equal(out[2], 0); assert.equal(out[3], 0);
});

test('packPages: height not a multiple of 8 pads the last page with zeros', () => {
  const w = 4, h = 10; const bits = new Uint8Array(w * h).fill(1);
  const out = packPages(bits, w, h);
  assert.equal(out.length, w * 2);
  assert.equal(out[0], 0xff);       // first page fully lit
  assert.equal(out[w], 0x03);       // rows 8,9 only
});

test('convertFrame ssd1306: 128x64 white frame -> 1024 bytes of 0xFF, black -> zeros', () => {
  const white = convertFrame(solid(128, 64, [255, 255, 255, 255]), { target: 'ssd1306', width: 128, height: 64 });
  assert.equal(white.bytes, 1024);
  assert.ok((white.data as Uint8Array).every((b) => b === 0xff));
  const black = convertFrame(solid(128, 64, [0, 0, 0, 255]), { target: 'ssd1306', width: 128, height: 64 });
  assert.ok((black.data as Uint8Array).every((b) => b === 0));
});

test('convertFrame sh1106 / ssd1309 use the same page layout as ssd1306', () => {
  const src = fromFn(32, 32, (x, y) => (((x >> 2) + (y >> 2)) & 1 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const a = convertFrame(src, { target: 'ssd1306', width: 128, height: 64 }).data;
  const b = convertFrame(src, { target: 'sh1106', width: 128, height: 64 }).data;
  const c = convertFrame(src, { target: 'ssd1309', width: 128, height: 64 }).data;
  assert.deepEqual(Array.from(a), Array.from(b)); assert.deepEqual(Array.from(a), Array.from(c));
});

test('128x32 gives 4 pages = 512 bytes', () => {
  assert.equal(convertFrame(solid(10, 10, [255, 255, 255, 255]), { target: 'ssd1306', width: 128, height: 32 }).bytes, 512);
});

test('threshold and invert', () => {
  const src = fromFn(8, 8, (x) => (x < 4 ? [200, 200, 200, 255] : [50, 50, 50, 255]));
  const lit = binarize(toLuma(src.data as Uint8ClampedArray, 8, 8), 8, 8, 'threshold', 128, false);
  assert.equal(lit[0], 1); assert.equal(lit[7], 0);
  const inv = binarize(toLuma(src.data as Uint8ClampedArray, 8, 8), 8, 8, 'threshold', 128, true);
  assert.equal(inv[0], 0); assert.equal(inv[7], 1);
  const hi = binarize(toLuma(src.data as Uint8ClampedArray, 8, 8), 8, 8, 'threshold', 220, false);
  assert.equal(hi[0], 0);
});

test('dithering keeps overall brightness: 50% grey is roughly half lit', () => {
  const grey = solid(64, 64, [128, 128, 128, 255]);
  for (const mode of ['floyd-steinberg', 'bayer'] as const) {
    const r = convertFrame(grey, { target: 'ssd1306', width: 64, height: 64, dither: mode, threshold: 128 });
    let on = 0; for (const b of r.data as Uint8Array) for (let i = 0; i < 8; i++) on += (b >> i) & 1;
    const frac = on / (64 * 64);
    assert.ok(frac > 0.35 && frac < 0.65, `${mode} lit fraction ${frac}`);
  }
});

test('fit modes: contain letterboxes with background, cover fills, stretch fills', () => {
  const src = solid(20, 10, [255, 255, 255, 255]); // 2:1 white
  const contain = resizeToCanvas(src, 20, 20, 'contain', [0, 0, 0]);
  assert.equal(contain[(0 * 20 + 10) * 4], 0);      // top row is letterbox
  assert.equal(contain[(10 * 20 + 10) * 4], 255);   // middle is image
  const cover = resizeToCanvas(src, 20, 20, 'cover', [0, 0, 0]);
  assert.equal(cover[(0 * 20 + 10) * 4], 255);
  const stretch = resizeToCanvas(src, 20, 20, 'stretch', [0, 0, 0]);
  assert.equal(stretch[(19 * 20 + 19) * 4], 255);
});

test('transparent pixels composite over the background (black = off)', () => {
  const src = solid(8, 8, [255, 255, 255, 0]);
  const r = convertFrame(src, { target: 'ssd1306', width: 8, height: 8 });
  assert.ok((r.data as Uint8Array).every((b) => b === 0));
});

test('downscaling averages (area filter): checkerboard becomes mid grey', () => {
  const src = fromFn(8, 8, (x, y) => ((x + y) & 1 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const out = resizeToCanvas(src, 2, 2, 'stretch', [0, 0, 0]);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs((out[i * 4] as number) - 127.5) < 1);
});

test('rgb565 conversion', () => {
  assert.equal(rgb565(255, 255, 255), 0xffff);
  assert.equal(rgb565(0, 0, 0), 0x0000);
  assert.equal(rgb565(255, 0, 0), 0xf800);
  assert.equal(rgb565(0, 255, 0), 0x07e0);
  assert.equal(rgb565(0, 0, 255), 0x001f);
  const f = convertFrame(solid(4, 4, [255, 0, 0, 255]), { target: 'rgb565', width: 4, height: 4 });
  assert.equal(f.bytes, 32);
  assert.ok((f.data as Uint16Array).every((v) => v === 0xf800));
  const inv = convertFrame(solid(2, 2, [255, 255, 255, 255]), { target: 'rgb565', width: 2, height: 2, invert: true });
  assert.ok((inv.data as Uint16Array).every((v) => v === 0));
});

test('invalid input is rejected with clear errors', () => {
  assert.throws(() => assertFrame({ width: 4, height: 4, data: new Uint8Array(10) }), /does not match/);
  assert.throws(() => convertFrame(solid(4, 4, [0, 0, 0, 255]), { target: 'ssd1306', width: 0, height: 8 }), /Invalid target size/);
});

test('toCArrayBody formats hex with correct width', () => {
  assert.equal(toCArrayBody(new Uint8Array([1, 255]), 16), '  0x01, 0xff');
  assert.equal(toCArrayBody(new Uint16Array([1, 0xf800]), 16), '  0x0001, 0xf800');
  assert.equal(toCArrayBody(new Uint8Array([1, 2, 3]), 2).split('\n').length, 2);
});
