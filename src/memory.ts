import type { Issue, ProjectConfig } from './types.js';
import { getBoard, getDisplay } from './hardware.js';

export interface MemoryUsage {
  /** Exact bytes of frame data + pointer tables that will be placed in flash. */
  assetFlashBytes: number;
  frameCount: number;
  soundNoteCount: number;
  ruleCount: number;
}
export interface MemoryItem { label: string; flashBytes: number; ramBytes: number; confidence: 'exact' | 'heuristic' }
export interface MemoryEstimate {
  items: MemoryItem[];
  flashBytes: number; ramBytes: number;
  flashBudget: number; ramBudget: number;
  flashPercent: number; ramPercent: number;
  status: 'ok' | 'warning' | 'over';
  issues: Issue[];
  note: string;
}

/**
 * HEURISTIC constants. These are rough, round numbers derived from typical Arduino build reports
 * (not measured by this engine) and only meant to flag configurations that are obviously too big.
 * Only the `exact` items (frame data, buffers, tables) are computed from the project itself.
 * Always trust the compiler's "Sketch uses X bytes / Global variables use Y bytes" output over this.
 */
const H = {
  esp32: { base: [260_000, 24_000], u8g2: [60_000, 1_500], gfx: [45_000, 1_500], ble: [260_000, 30_000], prefs: [8_000, 400], dfplayer: [8_000, 600], mods: { core: [6_000, 400], interactions: [2_500, 200], settings: [5_000, 200], clock: [3_000, 100], notifications: [3_500, 800], navigation: [4_500, 1_200], audio: [1_500, 100] } },
  avr: { base: [1_800, 200], u8g2: [11_000, 60], gfx: [9_000, 100], ble: [0, 0], prefs: [700, 20], dfplayer: [5_000, 250], mods: { core: [1_800, 120], interactions: [1_000, 80], settings: [2_600, 60], clock: [0, 0], notifications: [0, 0], navigation: [0, 0], audio: [600, 30] } },
} as const;
const FONT_FLASH = { small: 1_700, medium: 2_500, large: 6_000 };

export function estimateMemory(c: ProjectConfig, u: MemoryUsage): MemoryEstimate {
  const b = getBoard(c.board)!; const d = getDisplay(c.display.id)!;
  const h = H[b.arch];
  const W = c.display.width ?? d.width, Hh = c.display.height ?? d.height;
  const items: MemoryItem[] = [];
  const add = (label: string, flash: number, ram: number, confidence: MemoryItem['confidence']) => items.push({ label, flashBytes: flash, ramBytes: ram, confidence });

  add('Animation frame data and tables', u.assetFlashBytes, 0, 'exact');
  if (u.soundNoteCount) add('Sound tables', u.soundNoteCount * 4, 0, 'exact');
  add('Gesture rule table', u.ruleCount * 10, u.ruleCount * 5, 'exact');
  if (d.kind === 'mono') {
    const pageMode = b.arch === 'avr';
    add(pageMode ? 'Display page buffer (U8g2 page mode)' : 'Display frame buffer (U8g2 full buffer)', 0, pageMode ? W : (W * Math.ceil(Hh / 8)), 'exact');
    add('U8g2 library', h.u8g2[0], h.u8g2[1], 'heuristic');
    // The generated firmware only links the medium font when navigation is on and the large font when the clock is on.
    const f = FONT_FLASH.small + (c.features.navigation ? FONT_FLASH.medium : 0) + (c.features.clock ? FONT_FLASH.large : 0);
    add('U8g2 fonts', f, 0, 'heuristic');
  } else {
    add('Adafruit GFX + display driver', h.gfx[0], h.gfx[1], 'heuristic');
  }
  add('Arduino core + Serial', h.base[0], h.base[1], 'heuristic');
  add('Firmware modules (modes, animations, expressions)', h.mods.core[0], h.mods.core[1], 'heuristic');
  if (c.touch.type !== 'none') add('Touch + gesture detector', h.mods.interactions[0], h.mods.interactions[1], 'heuristic');
  if (c.features.settings) add('Settings menu and storage', h.mods.settings[0] + h.prefs[0], h.mods.settings[1] + h.prefs[1], 'heuristic');
  if (c.audio.driver !== 'none') add('Audio driver', h.mods.audio[0] + (c.audio.driver === 'dfplayer' ? h.dfplayer[0] : 0), h.mods.audio[1] + (c.audio.driver === 'dfplayer' ? h.dfplayer[1] : 0), 'heuristic');
  if (c.features.bluetooth) add('ChronosESP32 + NimBLE-Arduino + ESP32Time', h.ble[0], h.ble[1], 'heuristic');
  if (c.features.clock) add('Clock mode', h.mods.clock[0], h.mods.clock[1], 'heuristic');
  if (c.features.notifications) add('Notification mode', h.mods.notifications[0], h.mods.notifications[1], 'heuristic');
  if (c.features.navigation) add('Navigation mode', h.mods.navigation[0], h.mods.navigation[1], 'heuristic');

  const flash = items.reduce((s, i) => s + i.flashBytes, 0);
  const ram = items.reduce((s, i) => s + i.ramBytes, 0);
  const exactFlash = items.filter((i) => i.confidence === 'exact').reduce((s, i) => s + i.flashBytes, 0);
  const flashPercent = (flash / b.flashBytes) * 100, ramPercent = (ram / b.ramBytes) * 100;
  const issues: Issue[] = [];
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  const push = (severity: Issue['severity'], code: string, message: string) => issues.push({ severity, code, message });

  if (exactFlash > b.flashBytes) {
    push('error', 'FLASH_OVERFLOW', `Animation data alone is ${kb(exactFlash)} but ${b.name} has only ${kb(b.flashBytes)} of program flash. Remove frames, lower the display size, or choose a board with more flash.`);
  } else if (flashPercent > 100) {
    push('warning', 'FLASH_LIKELY_OVERFLOW', `Estimated flash use is ${kb(flash)} (${flashPercent.toFixed(0)}% of ${kb(b.flashBytes)}). The code-size part is a rough estimate, but this is very likely to fail at link time.`);
  } else if (flashPercent > 85) {
    push('warning', 'FLASH_HIGH', `Estimated flash use is ${kb(flash)} (${flashPercent.toFixed(0)}% of ${kb(b.flashBytes)}); little room is left.`);
  }
  const ramLimit = b.arch === 'avr' ? 75 : 85; // AVR needs headroom for stack and heap
  if (ramPercent > 100) push('warning', 'RAM_LIKELY_OVERFLOW', `Estimated static RAM is ${kb(ram)} (${ramPercent.toFixed(0)}% of ${kb(b.ramBytes)}); the sketch will likely not link or will crash at runtime.`);
  else if (ramPercent > ramLimit) push('warning', 'RAM_HIGH', `Estimated static RAM is ${kb(ram)} (${ramPercent.toFixed(0)}% of ${kb(b.ramBytes)}); ${b.arch === 'avr' ? 'AVR needs free RAM for the stack, so unstable behaviour is likely' : 'little heap will remain'}.`);
  const status = issues.some((i) => i.severity === 'error') || flashPercent > 100 || ramPercent > 100 ? 'over' : issues.length ? 'warning' : 'ok';
  return {
    items, flashBytes: flash, ramBytes: ram, flashBudget: b.flashBytes, ramBudget: b.ramBytes, flashPercent, ramPercent, status, issues,
    note: 'Frame data, buffers and tables are exact. Library/core/module sizes are rough heuristics, not compiler output. Build with Arduino CLI for real numbers.',
  };
}
