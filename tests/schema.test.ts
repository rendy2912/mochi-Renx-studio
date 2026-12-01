import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CURRENT_SCHEMA_VERSION, createDefaultProject, migrateProject, parseProject, type Migration } from '../src/schema.js';
import { ROOT } from './helpers.js';

const errs = (r: ReturnType<typeof parseProject>) => r.issues.filter((i) => i.severity === 'error').map((i) => i.code);

test('default project round-trips through JSON and parses', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64');
  const r = parseProject(JSON.stringify(c));
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.equal(r.config!.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(r.config!.pins, c.pins);
  assert.equal(r.config!.animations.length, c.animations.length);
});

test('all shipped examples parse', () => {
  const dir = join(ROOT, 'examples');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 2);
  for (const f of files) { const r = parseProject(readFileSync(join(dir, f), 'utf8')); assert.ok(r.ok, `${f}: ${JSON.stringify(r.issues)}`); }
});

test('malformed input gives clear errors, never throws', () => {
  assert.deepEqual(errs(parseProject('{nope')), ['JSON_INVALID']);
  assert.deepEqual(errs(parseProject([1, 2])), ['NOT_OBJECT']);
  assert.deepEqual(errs(parseProject(null)), ['NOT_OBJECT']);
  assert.deepEqual(errs(parseProject({})), ['SCHEMA_VERSION_MISSING']);
  assert.deepEqual(errs(parseProject({ schemaVersion: '1' })), ['SCHEMA_VERSION_MISSING']);
});

test('missing/unknown required fields are reported', () => {
  const r = parseProject({ schemaVersion: 1, name: '', board: 'pico', display: { id: 'x' }, pins: 3, animations: [] });
  const c = errs(r);
  for (const code of ['NAME_REQUIRED', 'BOARD_UNKNOWN', 'DISPLAY_UNKNOWN', 'PINS_REQUIRED', 'ANIMATIONS_REQUIRED', 'IDLE_REQUIRED']) assert.ok(c.includes(code), code);
  assert.match(r.issues.find((i) => i.code === 'BOARD_UNKNOWN')!.message, /esp32-devkit-v1/);
});

test('optional sections get defaults when omitted', () => {
  const full = createDefaultProject('esp32-devkit-v1', 'sh1106-128x64');
  const minimal = { schemaVersion: 1, name: 'm', board: full.board, display: { id: full.display.id }, pins: full.pins, animations: full.animations, idleAnimationId: 'idle' };
  const r = parseProject(minimal);
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.equal(r.config!.touch.multiTapWindowMs, 350);
  assert.equal(r.config!.display.rotation, 0);
  assert.equal(r.config!.modes.priorities.NOTIFICATION, 40);
  assert.deepEqual(r.config!.interactions, []);
});

test('partial sections merge with defaults rather than replacing them', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64') as unknown as Record<string, unknown>;
  c.touch = { longPressMs: 900 };
  const r = parseProject(c);
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.equal(r.config!.touch.longPressMs, 900);
  assert.equal(r.config!.touch.debounceMs, 30);
});

test('range, enum and id validation', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64');
  c.touch.debounceMs = 1; c.animations[0]!.fps = 0; c.animations[1]!.id = 'Bad Id'; c.settings.nextGesture = 'TAP9' as never;
  const r = parseProject(c);
  assert.ok(!r.ok);
  const paths = r.issues.map((i) => i.path);
  for (const p of ['touch.debounceMs', 'animations[0].fps', 'animations[1].id', 'settings.nextGesture']) assert.ok(paths.includes(p), p);
});

test('duplicate animation ids are rejected', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64'); c.animations[1]!.id = c.animations[0]!.id;
  assert.ok(errs(parseProject(c)).includes('ID_DUPLICATE'));
});

test('a project from a NEWER schema is refused without modification', () => {
  const doc = { ...createDefaultProject('esp32-c3', 'ssd1306-128x64'), schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
  const r = parseProject(doc);
  assert.deepEqual(errs(r), ['SCHEMA_TOO_NEW']);
  assert.equal(doc.schemaVersion, CURRENT_SCHEMA_VERSION + 1);
});

test('migrations run in order from the stored version to the target and do not mutate the input', () => {
  const migs: Record<number, Migration> = {
    1: (d) => ({ ...d, step1: true, renamed: d.old }),
    2: (d) => ({ ...d, step2: d.step1 === true }),
  };
  const input = { schemaVersion: 1, old: 'x' };
  const out = migrateProject(input, migs, 3);
  assert.equal(out.from, 1);
  assert.deepEqual(out.doc, { schemaVersion: 3, old: 'x', step1: true, renamed: 'x', step2: true });
  assert.deepEqual(input, { schemaVersion: 1, old: 'x' });
  assert.equal(migrateProject({ schemaVersion: 2, old: 1 }, migs, 3).doc!.schemaVersion, 3);
});

test('a missing migration step is reported', () => {
  const out = migrateProject({ schemaVersion: 1 }, { 2: (d) => d }, 3);
  assert.equal(out.issue!.code, 'SCHEMA_NO_MIGRATION');
});

test('JSON export/import preserves the project exactly', () => {
  const a = createDefaultProject('arduino-uno', 'ssd1306-128x32');
  const b = parseProject(JSON.stringify(a)).config!;
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
});
