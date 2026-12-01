import type { RawFrame } from './types.js';

export type FitMode = 'contain' | 'cover' | 'stretch';
export type DitherMode = 'threshold' | 'floyd-steinberg' | 'bayer';
export type DisplayTarget = 'ssd1306' | 'sh1106' | 'ssd1309' | 'rgb565';

export interface ConvertOptions {
  target: DisplayTarget;
  width: number; height: number;
  fit?: FitMode; dither?: DitherMode; threshold?: number; invert?: boolean;
  /** Background colour [r,g,b] used for letterboxing and for flattening transparency. Default black (pixel off). */
  background?: [number, number, number];
}
export interface ConvertedFrame {
  target: DisplayTarget; width: number; height: number;
  /** Mono: SSD1306/SH1106 page layout (see packPages). RGB565: Uint16Array of native-endian RGB565 values. */
  data: Uint8Array | Uint16Array;
  /** Size in bytes in flash. */
  bytes: number;
}

export function assertFrame(f: RawFrame): void {
  if (!Number.isInteger(f.width) || !Number.isInteger(f.height) || f.width < 1 || f.height < 1) throw new Error(`Invalid frame size ${f.width}x${f.height}`);
  if (f.data.length !== f.width * f.height * 4) throw new Error(`Frame data length ${f.data.length} does not match ${f.width}x${f.height} RGBA (${f.width * f.height * 4})`);
}

/** Resample to dw x dh with fit handling. Alpha is composited over `bg`. Area averaging (box filter). */
export function resizeToCanvas(src: RawFrame, dw: number, dh: number, fit: FitMode, bg: [number, number, number]): Uint8ClampedArray {
  assertFrame(src);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let i = 0; i < dw * dh; i++) { out[i * 4] = bg[0]; out[i * 4 + 1] = bg[1]; out[i * 4 + 2] = bg[2]; out[i * 4 + 3] = 255; }
  // Destination rectangle and the source window mapped onto it.
  let rw = dw, rh = dh, sx0 = 0, sy0 = 0, sw = src.width, sh = src.height;
  if (fit === 'contain') {
    const s = Math.min(dw / src.width, dh / src.height);
    rw = Math.max(1, Math.round(src.width * s)); rh = Math.max(1, Math.round(src.height * s));
  } else if (fit === 'cover') {
    const s = Math.max(dw / src.width, dh / src.height);
    sw = Math.min(src.width, dw / s); sh = Math.min(src.height, dh / s);
    sx0 = (src.width - sw) / 2; sy0 = (src.height - sh) / 2;
  }
  const ox = Math.floor((dw - rw) / 2), oy = Math.floor((dh - rh) / 2);
  const sxStep = sw / rw, syStep = sh / rh;
  for (let y = 0; y < rh; y++) {
    const ya = sy0 + y * syStep, yb = ya + syStep;
    for (let x = 0; x < rw; x++) {
      const xa = sx0 + x * sxStep, xb = xa + sxStep;
      let r = 0, g = 0, b = 0, wsum = 0;
      for (let yy = Math.floor(ya); yy < Math.ceil(yb) && yy < src.height; yy++) {
        const wy = Math.min(yy + 1, yb) - Math.max(yy, ya);
        for (let xx = Math.floor(xa); xx < Math.ceil(xb) && xx < src.width; xx++) {
          const w = wy * (Math.min(xx + 1, xb) - Math.max(xx, xa));
          if (w <= 0) continue;
          const i = (yy * src.width + xx) * 4;
          const a = (src.data[i + 3] as number) / 255;
          // composite over background before averaging
          r += w * ((src.data[i] as number) * a + bg[0] * (1 - a));
          g += w * ((src.data[i + 1] as number) * a + bg[1] * (1 - a));
          b += w * ((src.data[i + 2] as number) * a + bg[2] * (1 - a));
          wsum += w;
        }
      }
      if (wsum <= 0) continue;
      const o = ((oy + y) * dw + ox + x) * 4;
      out[o] = r / wsum; out[o + 1] = g / wsum; out[o + 2] = b / wsum; out[o + 3] = 255;
    }
  }
  return out;
}

/** Rec. 601 luma, 0..255. */
export function toLuma(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const l = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) l[i] = 0.299 * (rgba[i * 4] as number) + 0.587 * (rgba[i * 4 + 1] as number) + 0.114 * (rgba[i * 4 + 2] as number);
  return l;
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Returns one byte per pixel: 1 = lit, 0 = off. `invert` flips lit/off after dithering. */
export function binarize(luma: Float32Array, w: number, h: number, mode: DitherMode, threshold: number, invert: boolean): Uint8Array {
  const bits = new Uint8Array(w * h);
  if (mode === 'threshold') {
    for (let i = 0; i < bits.length; i++) bits[i] = (luma[i] as number) >= threshold ? 1 : 0;
  } else if (mode === 'bayer') {
    // Ordered dithering centred on the threshold so that `threshold` still shifts overall brightness.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = threshold + ((BAYER4[(y & 3) * 4 + (x & 3)] as number) - 7.5) * 16;
      bits[y * w + x] = (luma[y * w + x] as number) >= t ? 1 : 0;
    }
  } else {
    const buf = Float32Array.from(luma);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; const old = buf[i] as number;
      const nv = old >= threshold ? 255 : 0; bits[i] = nv ? 1 : 0;
      const e = old - nv;
      if (x + 1 < w) buf[i + 1] = (buf[i + 1] as number) + e * 7 / 16;
      if (y + 1 < h) {
        if (x > 0) buf[i + w - 1] = (buf[i + w - 1] as number) + e * 3 / 16;
        buf[i + w] = (buf[i + w] as number) + e * 5 / 16;
        if (x + 1 < w) buf[i + w + 1] = (buf[i + w + 1] as number) + e * 1 / 16;
      }
    }
  }
  if (invert) for (let i = 0; i < bits.length; i++) bits[i] = bits[i] ? 0 : 1;
  return bits;
}

/**
 * Pack 1-bit pixels into the SSD1306 / SH1106 / SSD1309 page layout, which is also U8g2's full-buffer layout:
 * the image is split into horizontal pages of 8 rows; each page is `width` bytes; within a byte bit0 is the top row.
 * SH1106 uses the identical byte layout (its 2-column RAM offset is handled by the driver, not by the data).
 */
export function packPages(bits: Uint8Array, w: number, h: number): Uint8Array {
  const pages = Math.ceil(h / 8);
  const out = new Uint8Array(w * pages);
  for (let p = 0; p < pages; p++) for (let x = 0; x < w; x++) {
    let b = 0;
    for (let i = 0; i < 8; i++) { const y = p * 8 + i; if (y < h && bits[y * w + x]) b |= 1 << i; }
    out[p * w + x] = b;
  }
  return out;
}

export function rgb565(r: number, g: number, b: number): number {
  return ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
}

export function packRgb565(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, invert = false): Uint16Array {
  const out = new Uint16Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let r = rgba[i * 4] as number, g = rgba[i * 4 + 1] as number, b = rgba[i * 4 + 2] as number;
    if (invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
    out[i] = rgb565(r, g, b);
  }
  return out;
}

/** Convert one RGBA frame for a display target. */
export function convertFrame(src: RawFrame, o: ConvertOptions): ConvertedFrame {
  if (!Number.isInteger(o.width) || !Number.isInteger(o.height) || o.width < 1 || o.height < 1) throw new Error(`Invalid target size ${o.width}x${o.height}`);
  const canvas = resizeToCanvas(src, o.width, o.height, o.fit ?? 'contain', o.background ?? [0, 0, 0]);
  if (o.target === 'rgb565') {
    const data = packRgb565(canvas, o.width, o.height, o.invert ?? false);
    return { target: o.target, width: o.width, height: o.height, data, bytes: data.length * 2 };
  }
  const bits = binarize(toLuma(canvas, o.width, o.height), o.width, o.height, o.dither ?? 'threshold', o.threshold ?? 128, o.invert ?? false);
  const data = packPages(bits, o.width, o.height);
  return { target: o.target, width: o.width, height: o.height, data, bytes: data.length };
}

/** Format values as a C array body (hex), wrapped at `perLine` entries. */
export function toCArrayBody(data: Uint8Array | Uint16Array, perLine = 16): string {
  const wide = data instanceof Uint16Array;
  const lines: string[] = [];
  for (let i = 0; i < data.length; i += perLine) {
    lines.push('  ' + Array.from(data.subarray(i, i + perLine), (v) => '0x' + v.toString(16).padStart(wide ? 4 : 2, '0')).join(', '));
  }
  return lines.join(',\n');
}
