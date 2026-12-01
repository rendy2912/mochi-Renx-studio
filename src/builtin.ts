import type { BuiltinPreset, RawFrame } from './types.js';

/** Minimal RGBA canvas: opaque black background, white drawing. */
class Canvas {
  readonly data: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) this.data[i * 4 + 3] = 255;
  }
  set(x: number, y: number, on: boolean): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const v = on ? 255 : 0; const i = (y * this.w + x) * 4;
    this.data[i] = v; this.data[i + 1] = v; this.data[i + 2] = v;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, on = true): void {
    if (rx < 0.5 || ry < 0.5) return;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.set(x, y, on);
  }
  line(x0: number, y0: number, x1: number, y1: number, t: number, on = true): void {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) * 2 + 1;
    for (let i = 0; i <= n; i++) {
      const f = i / n; this.ellipse(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, t / 2, t / 2, on);
    }
  }
  frame(): RawFrame { return { width: this.w, height: this.h, data: this.data }; }
}

export interface Metrics { w: number; h: number; ex: number[]; cy: number; rx: number; ry: number; t: number }
function metrics(w: number, h: number): Metrics {
  const rx = Math.max(2, w * 0.1), ry = Math.max(3, h * 0.28);
  return { w, h, ex: [w * 0.3, w * 0.7], cy: h * 0.5, rx, ry, t: Math.max(2, h * 0.09) };
}
const eyes = (c: Canvas, m: Metrics, scale: number, dx = 0) => {
  for (const x of m.ex) c.ellipse(x + dx, m.cy, m.rx, Math.max(0.6, m.ry * scale));
};

/** Generate RGBA frames for a preset at the given pixel size. Deterministic. */
export function builtinFrames(preset: BuiltinPreset, w: number, h: number): RawFrame[] {
  const m = metrics(w, h);
  const out: RawFrame[] = [];
  const make = (fn: (c: Canvas) => void) => { const c = new Canvas(w, h); fn(c); out.push(c.frame()); };
  switch (preset) {
    case 'eyes-idle': {
      // open, glance left/right, then a blink
      for (const [s, dx] of [[1, 0], [1, 0], [1, -m.rx * 0.6], [1, -m.rx * 0.6], [1, m.rx * 0.6], [1, 0], [0.5, 0], [0.12, 0], [0.5, 0]] as [number, number][]) make((c) => eyes(c, m, s, dx));
      break;
    }
    case 'eyes-intro': {
      for (const s of [0.05, 0.2, 0.45, 0.75, 1, 1.1, 1]) make((c) => eyes(c, m, s));
      break;
    }
    case 'eyes-happy': {
      for (const lift of [0, -m.ry * 0.12, 0, m.ry * 0.12]) make((c) => {
        for (const x of m.ex) { // ^ ^ eyes
          c.line(x - m.rx, m.cy + m.ry * 0.35 + lift, x, m.cy - m.ry * 0.35 + lift, m.t);
          c.line(x, m.cy - m.ry * 0.35 + lift, x + m.rx, m.cy + m.ry * 0.35 + lift, m.t);
        }
      });
      break;
    }
    case 'eyes-sad': {
      for (const s of [0.8, 0.75, 0.8, 0.45]) make((c) => {
        eyes(c, m, s);
        // drooping outer brows
        c.line(m.ex[0]! - m.rx * 1.2, m.cy - m.ry * 1.05, m.ex[0]! + m.rx * 1.2, m.cy - m.ry * 0.55, m.t, false);
        c.line(m.ex[1]! + m.rx * 1.2, m.cy - m.ry * 1.05, m.ex[1]! - m.rx * 1.2, m.cy - m.ry * 0.55, m.t, false);
      });
      break;
    }
    case 'eyes-angry': {
      for (const j of [0, 1, 0, -1]) make((c) => {
        eyes(c, m, 0.7, j * 0.5);
        // slanted lids covering the inner-top of each eye
        c.line(m.ex[0]! - m.rx * 1.3, m.cy - m.ry * 0.9, m.ex[0]! + m.rx * 1.3, m.cy - m.ry * 0.2, m.t * 1.6, false);
        c.line(m.ex[1]! + m.rx * 1.3, m.cy - m.ry * 0.9, m.ex[1]! - m.rx * 1.3, m.cy - m.ry * 0.2, m.t * 1.6, false);
      });
      break;
    }
    case 'eyes-sleep': {
      for (const t of [1, 1.4, 1, 0.7]) make((c) => {
        for (const x of m.ex) c.line(x - m.rx, m.cy, x + m.rx, m.cy, m.t * t);
      });
      break;
    }
    case 'eyes-surprise': {
      for (const s of [1.1, 1.25, 1.1]) make((c) => {
        for (const x of m.ex) { c.ellipse(x, m.cy, m.rx * 1.2 * s, m.ry * 1.2 * s); c.ellipse(x, m.cy, m.rx * 0.35, m.ry * 0.35, false); }
      });
      break;
    }
  }
  return out;
}
