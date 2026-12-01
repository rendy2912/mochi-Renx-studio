#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseProject } from './schema.js';
import { generateFirmware } from './firmware/generate.js';

const [, , input, outDir] = process.argv;
if (!input || !outDir) {
  console.error('Usage: mochi-generate <project.json> <output-dir>\nProjects that use custom frames cannot be generated from the CLI (built-in animations only).');
  process.exit(2);
}
const parsed = parseProject(readFileSync(input, 'utf8'));
const show = (i: { severity: string; code: string; message: string }) => console.error(`${i.severity.toUpperCase()} [${i.code}] ${i.message}`);
if (!parsed.ok || !parsed.config) { parsed.issues.forEach(show); process.exit(1); }
const r = generateFirmware(parsed.config);
r.issues.filter((i) => i.severity !== 'info').forEach(show);
if (!r.ok) process.exit(1);
const root = resolve(outDir, 'Mochi_Firmware');
for (const [path, content] of Object.entries(r.files)) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}
console.log(`Wrote ${Object.keys(r.files).length} files to ${root}`);
console.log(`Estimated flash ${(r.memory!.flashBytes / 1024).toFixed(0)} KB (${r.memory!.flashPercent.toFixed(0)}%), RAM ${(r.memory!.ramBytes / 1024).toFixed(1)} KB (${r.memory!.ramPercent.toFixed(0)}%). Not compiled: see README.md in the output.`);
