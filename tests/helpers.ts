import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseProject } from '../src/schema.js';
import type { ProjectConfig, RawFrame } from '../src/types.js';

const here = dirname(fileURLToPath(import.meta.url));
// compiled tests live in dist/tests; examples and stubs live in the project root
export const ROOT = join(here, '..', '..');
export function loadExample(name: string): ProjectConfig {
  const r = parseProject(readFileSync(join(ROOT, 'examples', name), 'utf8'));
  if (!r.ok || !r.config) throw new Error(`example ${name} invalid: ${JSON.stringify(r.issues)}`);
  return r.config;
}
export function solid(w: number, h: number, rgba: [number, number, number, number]): RawFrame {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
}
export function fromFn(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]): RawFrame {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
}
