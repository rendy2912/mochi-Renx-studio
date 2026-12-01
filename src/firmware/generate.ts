import type { Issue, ProjectConfig, RawFrame, SoundConfig } from '../types.js';
import { getBoard, getDisplay } from '../hardware.js';
import { validateProject, hasErrors } from '../validate.js';
import { convertFrame, type DisplayTarget, type ConvertedFrame } from '../image.js';
import { builtinFrames } from '../builtin.js';
import { estimateMemory, type MemoryEstimate } from '../memory.js';
import { GESTURE_ID, ENGINE_VERSION, configH, displayH, modeManagerH, animationsH, animationAssetH, expressionsH, audioH, interactionsH, type Ctx, type UsedAnim } from './templates-core.js';
import { chronosH, bluetoothH, clockModeH, navigationH, notificationsH, settingsH, sketchIno, librariesTxt, readmeMd } from './templates-features.js';

export interface GenerateResult {
  ok: boolean;
  /** path -> file content. Empty when ok is false. Paths are relative to the Mochi_Firmware/ folder. */
  files: Record<string, string>;
  issues: Issue[];
  memory?: MemoryEstimate;
  modules: string[];
  engineVersion: string;
}

const MAX_FRAMES_PER_ANIM = 1000;

export function generateFirmware(c: ProjectConfig, assets: Record<string, RawFrame[]> = {}): GenerateResult {
  const issues = validateProject(c, assets);
  const fail = (): GenerateResult => ({ ok: false, files: {}, issues, modules: [], engineVersion: ENGINE_VERSION });
  if (hasErrors(issues)) return fail();

  const b = getBoard(c.board)!; const d = getDisplay(c.display.id)!;
  const W = c.display.width ?? d.width, H = c.display.height ?? d.height;
  const mono = d.kind === 'mono';
  const hasBle = c.features.bluetooth;
  const hasSettings = c.features.settings && c.settings.items.length > 0;
  const settingsItems = c.settings.items.filter((i) => (i !== 'bluetooth' || hasBle) && (i !== 'volume' || (c.audio.driver !== 'none' && c.sounds.length > 0)));
  if (c.features.settings && settingsItems.length === 0) {
    issues.push({ severity: 'error', code: 'SETTINGS_EMPTY', message: 'features.settings is on but no settings item remains available for this hardware.', path: 'settings.items' });
    return fail();
  }
  const hasTouch = c.touch.type !== 'none';
  const hasAudio = c.audio.driver !== 'none' && c.sounds.length > 0;
  if (c.audio.driver !== 'none' && c.sounds.length === 0) issues.push({ severity: 'warning', code: 'AUDIO_NO_SOUNDS', message: `audio.driver is "${c.audio.driver}" but no sounds are defined; the audio module is not generated.`, path: 'sounds' });
  const sounds: SoundConfig[] = hasAudio ? c.sounds : [];
  const hasExpr = c.expressions.length > 0;
  const hasRules = hasTouch && c.interactions.length > 0;

  // Collect the animations that are actually referenced.
  const order: string[] = [];
  const use = (id?: string) => { if (id && !order.includes(id)) order.push(id); };
  use(c.idleAnimationId); use(c.introAnimationId);
  c.expressions.forEach((e) => use(e.animationId));
  if (hasBle && c.features.clock) use(c.clock.animationId);
  if (hasBle && c.features.navigation) use(c.navigation.animationId);
  if (hasBle && c.features.notifications) use(c.notifications.animationId);
  const target: DisplayTarget = mono ? (d.controller.toLowerCase() as DisplayTarget) : 'rgb565';
  const anims: UsedAnim[] = [];
  for (const id of order) {
    const cfg = c.animations.find((a) => a.id === id)!;
    const src: RawFrame[] = cfg.source.kind === 'builtin' ? builtinFrames(cfg.source.preset, W, H) : (assets[id] ?? []);
    if (src.length === 0 || src.length > MAX_FRAMES_PER_ANIM) {
      issues.push({ severity: 'error', code: 'ANIM_FRAME_COUNT', message: `Animation "${id}" has ${src.length} frames; it needs between 1 and ${MAX_FRAMES_PER_ANIM}.`, path: `animations.${id}` });
      return fail();
    }
    let frames: ConvertedFrame[];
    try {
      frames = src.map((f) => convertFrame(f, { target, width: W, height: H, fit: cfg.fit, dither: cfg.dither, threshold: cfg.threshold, invert: cfg.invert }));
    } catch (e) {
      issues.push({ severity: 'error', code: 'ANIM_CONVERT', message: `Animation "${id}": ${(e as Error).message}`, path: `animations.${id}` });
      return fail();
    }
    anims.push({ cfg, index: anims.length, frames, ident: `anim_${id}` });
  }

  const frameBytes = anims[0]!.frames[0]!.bytes;
  const tapNums = c.interactions.filter((r) => r.gesture !== 'LONG').map((r) => GESTURE_ID[r.gesture]);
  if (hasSettings) for (const g of [c.settings.nextGesture, c.settings.changeGesture, c.settings.exitGesture]) if (g !== 'LONG') tapNums.push(GESTURE_ID[g]);
  const introAnim = anims.find((a) => a.cfg.id === c.introAnimationId);
  const x: Ctx = {
    c, b, d, W, H, mono, avr: b.arch === 'avr', pageMode: mono && b.arch === 'avr', frameBytes,
    anims, animIndex: new Map(anims.map((a) => [a.cfg.id, a.index])),
    sounds, soundIndex: new Map(sounds.map((s, i) => [s.id, i])),
    exprIndex: new Map(c.expressions.map((e, i) => [e.id, i])),
    hasAudio, hasTouch, hasBle, hasSettings,
    hasClock: hasBle && c.features.clock, hasNav: hasBle && c.features.navigation, hasNotif: hasBle && c.features.notifications,
    hasExpr, hasRules, maxTap: Math.max(1, ...tapNums),
    introMs: introAnim ? Math.ceil((introAnim.frames.length * 1000) / introAnim.cfg.fps) + 100 : 0,
    settingsItems,
  };

  const files: Record<string, string> = {};
  files['config.h'] = configH(x) + (x.introMs ? `#define MOCHI_INTRO_MS ${x.introMs}\n` : '');
  files['display.h'] = displayH(x);
  files['mode_manager.h'] = modeManagerH(x);
  files['animations.h'] = animationsH(x);
  for (const a of anims) files[`src/assets/anim_${a.cfg.id}.h`] = animationAssetH(x, a);
  if (hasExpr) files['expressions.h'] = expressionsH(x);
  if (hasAudio) files['audio.h'] = audioH(x);
  if (hasTouch) files['interactions.h'] = interactionsH(x);
  if (hasBle) { files['chronos.h'] = chronosH(x); files['bluetooth.h'] = bluetoothH(x); }
  if (x.hasClock) files['clock_mode.h'] = clockModeH(x);
  if (x.hasNav) files['navigation.h'] = navigationH(x);
  if (x.hasNotif) files['notifications.h'] = notificationsH(x);
  if (hasSettings) files['settings.h'] = settingsH(x);
  files['Mochi_Firmware.ino'] = sketchIno(x);
  files['libraries.txt'] = librariesTxt(x);

  const assetFlash = anims.reduce((s, a) => s + a.frames.reduce((t, f) => t + f.bytes, 0) + a.frames.length * (x.avr ? 2 : 4) + 8, 0);
  const memory = estimateMemory(c, { assetFlashBytes: assetFlash, frameCount: anims.reduce((s, a) => s + a.frames.length, 0), soundNoteCount: sounds.reduce((s, q) => s + (q.notes?.length ?? 1), 0), ruleCount: hasRules ? c.interactions.length : 0 });
  issues.push(...memory.issues);
  if (hasErrors(issues)) return fail();
  files['README.md'] = readmeMd(x, issues, memory);

  // Deterministic order: root files, then sub-paths.
  const sorted: Record<string, string> = {};
  for (const k of Object.keys(files).sort()) sorted[k] = files[k]!;
  return { ok: true, files: sorted, issues, memory, modules: Object.keys(sorted), engineVersion: ENGINE_VERSION };
}
