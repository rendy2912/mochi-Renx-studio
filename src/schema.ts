import type {
  AnimationCategory, BoardId, BuiltinPreset, DisplayId, GestureName, Issue, ModeName, PinMap,
  ProjectConfig, Rule, SettingsItem, Transition,
} from './types.js';
import { BOARD_IDS, DISPLAY_IDS, getBoard, getDisplay } from './hardware.js';

/** Bump when the stored project shape changes, and register a migration from the previous version. */
export const CURRENT_SCHEMA_VERSION = 1;

export const MODES: ModeName[] = ['IDLE', 'INTRO', 'EXPRESSION', 'CLOCK', 'NAVIGATION', 'NOTIFICATION', 'SETTINGS'];
export const GESTURES: GestureName[] = ['TAP1', 'TAP2', 'TAP3', 'TAP4', 'LONG'];
export const CATEGORIES: AnimationCategory[] = ['intro', 'idle', 'happy', 'sad', 'angry', 'sleep', 'surprise', 'custom', 'touch', 'navigation', 'notification'];
export const PRESETS: BuiltinPreset[] = ['eyes-idle', 'eyes-happy', 'eyes-sad', 'eyes-angry', 'eyes-sleep', 'eyes-surprise', 'eyes-intro'];
export const SETTINGS_ITEMS: SettingsItem[] = ['animSpeed', 'introSpeed', 'brightness', 'invert', 'volume', 'bluetooth', 'save', 'discard', 'factoryReset'];
export const ID_PATTERN = /^[a-z][a-z0-9_]{0,23}$/;

export type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;
/** migrations[n] upgrades a version-n document to version n+1. Empty until a second schema version exists. */
export const MIGRATIONS: Record<number, Migration> = {};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Default pin suggestions per board (all pass validation without errors). */
const DEFAULT_PINS: Record<BoardId, PinMap> = {
  'esp32-devkit-v1': { sda: 21, scl: 22, touch: 4, buzzer: 25, dfRx: 16, dfTx: 17, cs: 25, dc: 26, rst: 27, mosi: 23, sck: 18 },
  'esp32-c3': { sda: 5, scl: 6, touch: 3, buzzer: 4, dfRx: 7, dfTx: 10, cs: 10, dc: 1, rst: 0, mosi: 7, sck: 6 },
  'esp32-s2': { sda: 8, scl: 9, touch: 5, buzzer: 6, dfRx: 15, dfTx: 16, cs: 10, dc: 13, rst: 14, mosi: 11, sck: 12 },
  'esp32-s3': { sda: 8, scl: 9, touch: 5, buzzer: 6, dfRx: 15, dfTx: 16, cs: 10, dc: 13, rst: 14, mosi: 11, sck: 12 },
  'arduino-uno': { sda: 18, scl: 19, touch: 2, buzzer: 6, dfRx: 4, dfTx: 5, cs: 10, dc: 9, rst: 8, mosi: 11, sck: 13 },
  'arduino-nano': { sda: 18, scl: 19, touch: 2, buzzer: 6, dfRx: 4, dfTx: 5, cs: 10, dc: 9, rst: 8, mosi: 11, sck: 13 },
  'arduino-mega': { sda: 20, scl: 21, touch: 2, buzzer: 8, dfRx: 10, dfTx: 11, cs: 53, dc: 49, rst: 48, mosi: 51, sck: 52 },
};

/** Build a complete, structurally valid project using the engine's built-in procedural eye animations. */
export function createDefaultProject(board: BoardId, display: DisplayId, name = 'My Mochi'): ProjectConfig {
  const d = getDisplay(display);
  const p = DEFAULT_PINS[board];
  const pins: PinMap = d?.bus === 'spi'
    ? { mosi: p.mosi, sck: p.sck, cs: p.cs, dc: p.dc, rst: p.rst, touch: p.touch, buzzer: p.buzzer, dfRx: p.dfRx, dfTx: p.dfTx }
    : { sda: p.sda, scl: p.scl, touch: p.touch, buzzer: p.buzzer, dfRx: p.dfRx, dfTx: p.dfTx };
  const anim = (id: string, category: AnimationCategory, preset: BuiltinPreset, fps: number, loop: boolean) => ({
    id, name: id, category, fps, loop, fit: 'contain' as const, dither: 'threshold' as const, threshold: 128, invert: false,
    source: { kind: 'builtin' as const, preset },
  });
  const hasBle = getBoard(board)?.hasBle ?? false;
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION, name, board,
    display: { id: display, rotation: 0 },
    pins,
    touch: { type: 'ttp223', activeLow: false, threshold: 40, debounceMs: 30, multiTapWindowMs: 350, longPressMs: 700 },
    audio: { driver: 'none' }, sounds: [],
    animations: [
      anim('intro', 'intro', 'eyes-intro', 10, false), anim('idle', 'idle', 'eyes-idle', 8, true),
      anim('happy', 'happy', 'eyes-happy', 6, true), anim('sad', 'sad', 'eyes-sad', 6, true),
      anim('angry', 'angry', 'eyes-angry', 6, true), anim('sleep', 'sleep', 'eyes-sleep', 3, true),
      anim('surprise', 'surprise', 'eyes-surprise', 6, true),
    ],
    expressions: [
      { id: 'expression1', name: 'Expression 1', animationId: 'happy', durationMs: 3000 },
      { id: 'expression2', name: 'Expression 2', animationId: 'surprise', durationMs: 2500 },
      { id: 'expression3', name: 'Expression 3', animationId: 'sleep', durationMs: 5000 },
    ],
    idleAnimationId: 'idle', introAnimationId: 'intro',
    interactions: ([
      { gesture: 'TAP1', action: { kind: 'expression', expressionId: 'expression1', cooldownMs: 0, transition: 'cut' } },
      { gesture: 'TAP2', action: { kind: 'expression', expressionId: 'expression2', cooldownMs: 0, transition: 'cut' } },
      { gesture: 'TAP3', action: { kind: 'mode', mode: 'SETTINGS', cooldownMs: 0, transition: 'cut' } },
      { gesture: 'TAP4', action: { kind: 'mode', mode: 'CLOCK', cooldownMs: 0, transition: 'cut' } },
      { gesture: 'LONG', action: { kind: 'expression', expressionId: 'expression3', cooldownMs: 0, transition: 'wipe' } },
    ] as Rule[]).filter((r) => hasBle || !(r.action.kind === 'mode' && r.action.mode === 'CLOCK')),
    features: { settings: true, clock: hasBle, navigation: hasBle, notifications: hasBle, bluetooth: hasBle },
    bluetooth: { deviceName: 'Mochi', enabledByDefault: true },
    modes: {
      priorities: { IDLE: 0, CLOCK: 10, EXPRESSION: 20, NAVIGATION: 30, NOTIFICATION: 40, INTRO: 50, SETTINGS: 60 },
      returnTo: { IDLE: 'idle', INTRO: 'idle', EXPRESSION: 'previous', CLOCK: 'idle', NAVIGATION: 'previous', NOTIFICATION: 'previous', SETTINGS: 'previous' },
    },
    clock: { format: 'auto', layout: 'big', showDate: true, animationMs: 0 },
    navigation: { showDuration: true, showEta: true, animationMs: 0 },
    notifications: { durationMs: 6000, showApp: true, showTitle: true, showText: true, animationMs: 0 },
    settings: {
      items: ['animSpeed', 'introSpeed', 'brightness', 'invert', ...(hasBle ? ['bluetooth' as const] : []), 'save', 'discard', 'factoryReset'],
      nextGesture: 'TAP1', changeGesture: 'TAP2', exitGesture: 'LONG', idleTimeoutMs: 30000,
    },
    defaults: { animSpeedPct: 100, introSpeedPct: 100, brightness: 255, invert: false, volume: 60 },
  };
}

export interface ParseResult { ok: boolean; config?: ProjectConfig; issues: Issue[]; migratedFrom?: number }

/** Apply registered migrations until the document reaches CURRENT_SCHEMA_VERSION. */
export function migrateProject(doc: Obj, migrations: Record<number, Migration> = MIGRATIONS, target = CURRENT_SCHEMA_VERSION): { doc?: Obj; issue?: Issue; from?: number } {
  const v = doc.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    return { issue: { severity: 'error', code: 'SCHEMA_VERSION_MISSING', path: 'schemaVersion', message: 'schemaVersion must be a positive integer. This file was not produced by Mochi Core Engine.' } };
  }
  if (v > target) {
    return { issue: { severity: 'error', code: 'SCHEMA_TOO_NEW', path: 'schemaVersion', message: `Project uses schema v${v} but this engine only understands up to v${target}. Update the engine; the project was not modified.` } };
  }
  let cur: Obj = doc; let ver = v;
  while (ver < target) {
    const m = migrations[ver];
    if (!m) return { issue: { severity: 'error', code: 'SCHEMA_NO_MIGRATION', path: 'schemaVersion', message: `No migration registered from schema v${ver} to v${ver + 1}.` } };
    cur = { ...m(structuredClone(cur)), schemaVersion: ver + 1 };
    ver++;
  }
  return { doc: cur, from: v };
}

function mergeDefaults(def: unknown, val: unknown): unknown {
  if (Array.isArray(def) || !isObj(def)) return val === undefined ? def : val;
  if (!isObj(val)) return val === undefined ? def : val;
  const out: Obj = { ...val };
  for (const k of Object.keys(def)) out[k] = mergeDefaults(def[k], val[k]);
  return out;
}

/** Parse + migrate + fill defaults + structurally validate a project document (object or JSON string). */
export function parseProject(input: unknown): ParseResult {
  const issues: Issue[] = [];
  const err = (code: string, path: string, message: string) => issues.push({ severity: 'error', code, path, message });
  let doc = input;
  if (typeof doc === 'string') {
    try { doc = JSON.parse(doc); } catch (e) { err('JSON_INVALID', '', `Not valid JSON: ${(e as Error).message}`); return { ok: false, issues }; }
  }
  if (!isObj(doc)) { err('NOT_OBJECT', '', 'Project must be a JSON object.'); return { ok: false, issues }; }

  const mig = migrateProject(doc);
  if (mig.issue || !mig.doc) { issues.push(mig.issue!); return { ok: false, issues }; }
  const d = mig.doc;

  // Required structure
  const board = d.board; const disp = isObj(d.display) ? d.display : undefined;
  if (typeof d.name !== 'string' || !d.name.trim()) err('NAME_REQUIRED', 'name', 'Project name must be a non-empty string.');
  if (typeof board !== 'string' || !getBoard(board)) err('BOARD_UNKNOWN', 'board', `Unknown board "${String(board)}". Supported: ${BOARD_IDS.join(', ')}.`);
  if (!disp || typeof disp.id !== 'string' || !getDisplay(disp.id)) err('DISPLAY_UNKNOWN', 'display.id', `Unknown display "${String(disp?.id)}". Supported: ${DISPLAY_IDS.join(', ')}.`);
  if (!isObj(d.pins)) err('PINS_REQUIRED', 'pins', 'pins must be an object.');
  if (!Array.isArray(d.animations) || d.animations.length === 0) err('ANIMATIONS_REQUIRED', 'animations', 'At least one animation is required.');
  if (typeof d.idleAnimationId !== 'string') err('IDLE_REQUIRED', 'idleAnimationId', 'idleAnimationId must reference an animation.');
  if (issues.length) return { ok: false, issues, migratedFrom: mig.from };

  const base = createDefaultProject(board as BoardId, (disp as Obj).id as DisplayId);
  const optional = ['display', 'touch', 'audio', 'features', 'bluetooth', 'modes', 'clock', 'navigation', 'notifications', 'settings', 'defaults'] as const;
  const merged: Obj = { ...d };
  for (const k of optional) merged[k] = mergeDefaults((base as unknown as Obj)[k], d[k]);
  for (const k of ['sounds', 'expressions', 'interactions'] as const) if (merged[k] === undefined) merged[k] = [];

  // Type checks on the merged document
  const num = (path: string, v: unknown, lo: number, hi: number) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) err('RANGE', path, `${path} must be an integer between ${lo} and ${hi} (got ${JSON.stringify(v)}).`);
  };
  const oneOf = (path: string, v: unknown, list: readonly string[]) => {
    if (typeof v !== 'string' || !list.includes(v)) err('ENUM', path, `${path} must be one of: ${list.join(', ')} (got ${JSON.stringify(v)}).`);
  };
  const bool = (path: string, v: unknown) => { if (typeof v !== 'boolean') err('BOOLEAN', path, `${path} must be true or false.`); };
  const optId = (path: string, v: unknown) => { if (v !== undefined && (typeof v !== 'string' || !ID_PATTERN.test(v))) err('ID_FORMAT', path, `${path} must match ${ID_PATTERN}.`); };

  const m = merged as unknown as ProjectConfig;
  if (m.display.rotation !== 0 && m.display.rotation !== 2) err('ENUM', 'display.rotation', 'display.rotation must be 0 or 2 (180 degrees).');
  for (const [k, v] of Object.entries(m.pins)) if (v !== undefined) num(`pins.${k}`, v, 0, 255);
  oneOf('touch.type', m.touch.type, ['none', 'ttp223', 'capacitive']);
  bool('touch.activeLow', m.touch.activeLow);
  num('touch.threshold', m.touch.threshold, 0, 65535);
  num('touch.debounceMs', m.touch.debounceMs, 5, 200);
  num('touch.multiTapWindowMs', m.touch.multiTapWindowMs, 100, 1000);
  num('touch.longPressMs', m.touch.longPressMs, 300, 5000);
  oneOf('audio.driver', m.audio.driver, ['none', 'passive', 'active', 'dfplayer']);
  for (const k of ['settings', 'clock', 'navigation', 'notifications', 'bluetooth'] as const) bool(`features.${k}`, m.features[k]);
  num('defaults.animSpeedPct', m.defaults.animSpeedPct, 25, 400);
  num('defaults.introSpeedPct', m.defaults.introSpeedPct, 25, 400);
  num('defaults.brightness', m.defaults.brightness, 0, 255);
  num('defaults.volume', m.defaults.volume, 0, 100);
  for (const mode of MODES) {
    num(`modes.priorities.${mode}`, m.modes.priorities[mode], 0, 254);
    oneOf(`modes.returnTo.${mode}`, m.modes.returnTo[mode], ['previous', 'idle']);
  }
  oneOf('clock.format', m.clock.format, ['auto', '12h', '24h']);
  oneOf('clock.layout', m.clock.layout, ['big', 'compact']);
  num('notifications.durationMs', m.notifications.durationMs, 500, 60000);
  for (const k of ['clock', 'navigation', 'notifications'] as const) { num(`${k}.animationMs`, m[k].animationMs, 0, 10000); optId(`${k}.animationId`, m[k].animationId); }
  oneOf('settings.nextGesture', m.settings.nextGesture, GESTURES);
  oneOf('settings.changeGesture', m.settings.changeGesture, GESTURES);
  oneOf('settings.exitGesture', m.settings.exitGesture, GESTURES);
  num('settings.idleTimeoutMs', m.settings.idleTimeoutMs, 0, 600000);
  if (!Array.isArray(m.settings.items) || m.settings.items.some((i) => !SETTINGS_ITEMS.includes(i))) err('ENUM', 'settings.items', `settings.items entries must be among: ${SETTINGS_ITEMS.join(', ')}.`);
  if (typeof m.bluetooth.deviceName !== 'string') err('STRING', 'bluetooth.deviceName', 'bluetooth.deviceName must be a string.');

  const ids = new Set<string>();
  m.animations.forEach((a, i) => {
    const p = `animations[${i}]`;
    if (!isObj(a)) { err('NOT_OBJECT', p, `${p} must be an object.`); return; }
    if (typeof a.id !== 'string' || !ID_PATTERN.test(a.id)) err('ID_FORMAT', `${p}.id`, `${p}.id must match ${ID_PATTERN} (lowercase letters, digits, underscore).`);
    else if (ids.has(a.id)) err('ID_DUPLICATE', `${p}.id`, `Duplicate animation id "${a.id}".`);
    else ids.add(a.id);
    oneOf(`${p}.category`, a.category, CATEGORIES);
    num(`${p}.fps`, a.fps, 1, 60);
    bool(`${p}.loop`, a.loop);
    oneOf(`${p}.fit`, a.fit, ['contain', 'cover', 'stretch']);
    oneOf(`${p}.dither`, a.dither, ['threshold', 'floyd-steinberg', 'bayer']);
    num(`${p}.threshold`, a.threshold, 0, 255);
    if (!isObj(a.source) || (a.source.kind !== 'frames' && a.source.kind !== 'builtin')) err('ENUM', `${p}.source`, `${p}.source.kind must be "builtin" or "frames".`);
    else if (a.source.kind === 'builtin') oneOf(`${p}.source.preset`, (a.source as Obj).preset, PRESETS);
  });
  (m.sounds as unknown[]).forEach((s, i) => { if (!isObj(s) || typeof s.id !== 'string' || !ID_PATTERN.test(s.id)) err('ID_FORMAT', `sounds[${i}].id`, `sounds[${i}].id must match ${ID_PATTERN}.`); });
  (m.expressions as unknown[]).forEach((s, i) => { if (!isObj(s) || typeof s.id !== 'string' || !ID_PATTERN.test(s.id)) err('ID_FORMAT', `expressions[${i}].id`, `expressions[${i}].id must match ${ID_PATTERN}.`); });
  (m.interactions as unknown[]).forEach((r, i) => {
    const p = `interactions[${i}]`;
    if (!isObj(r) || !isObj(r.action)) { err('NOT_OBJECT', p, `${p} must have a gesture and an action.`); return; }
    oneOf(`${p}.gesture`, r.gesture, GESTURES);
    oneOf(`${p}.action.kind`, r.action.kind, ['expression', 'mode']);
    oneOf(`${p}.action.transition`, r.action.transition, ['cut', 'wipe'] satisfies Transition[]);
    num(`${p}.action.cooldownMs`, r.action.cooldownMs, 0, 600000);
  });

  if (issues.length) return { ok: false, issues, migratedFrom: mig.from };
  return { ok: true, config: m, issues, migratedFrom: mig.from };
}
