import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateFirmware } from '../src/firmware/generate.js';
import { createDefaultProject } from '../src/schema.js';
import { estimateMemory } from '../src/memory.js';
import { ROOT, loadExample, solid } from './helpers.js';
import type { ProjectConfig, RawFrame } from '../src/types.js';

const gen = (c: ProjectConfig, assets?: Record<string, RawFrame[]>) => generateFirmware(c, assets);

test('C3 example generates every required module (and only those)', () => {
  const r = gen(loadExample('esp32-c3-ssd1306.json'));
  assert.ok(r.ok, JSON.stringify(r.issues));
  for (const f of ['Mochi_Firmware.ino', 'config.h', 'display.h', 'animations.h', 'expressions.h', 'interactions.h', 'audio.h', 'bluetooth.h', 'chronos.h', 'clock_mode.h', 'navigation.h', 'notifications.h', 'settings.h', 'mode_manager.h', 'libraries.txt', 'README.md', 'src/assets/anim_idle.h'])
    assert.ok(f in r.files, `missing ${f}`);
});

test('Uno build without Bluetooth/audio omits those modules', () => {
  const c = createDefaultProject('arduino-uno', 'ssd1306-128x32'); c.introAnimationId = undefined; delete c.introAnimationId;
  const r = gen(c);
  assert.ok(r.ok, JSON.stringify(r.issues));
  for (const f of ['chronos.h', 'bluetooth.h', 'clock_mode.h', 'navigation.h', 'notifications.h', 'audio.h']) assert.ok(!(f in r.files), `unexpected ${f}`);
  assert.match(r.files['config.h']!, /MOCHI_ARCH_AVR 1/);
  assert.match(r.files['config.h']!, /MOCHI_PAGE_MODE 1/);
  assert.match(r.files['display.h']!, /_1_HW_I2C/); // U8g2 page-buffer class on AVR
  assert.match(r.files['settings.h']!, /EEPROM/);
  assert.doesNotMatch(r.files['Mochi_Firmware.ino']!, /btBegin/);
});

test('generated config reflects pins, display, timing and gestures', () => {
  const r = gen(loadExample('esp32-c3-ssd1306.json'));
  const cfg = r.files['config.h']!;
  assert.match(cfg, /#define PIN_SDA 5/); assert.match(cfg, /#define PIN_SCL 6/);
  assert.match(cfg, /#define PIN_TOUCH 3/); assert.match(cfg, /#define PIN_BUZZER 4/);
  assert.match(cfg, /#define DISPLAY_WIDTH 128/); assert.match(cfg, /#define MOCHI_FRAME_BYTES 1024/);
  assert.match(cfg, /#define MULTITAP_WINDOW_MS 350/); assert.match(cfg, /#define MOCHI_MAX_TAPS 4/);
  assert.match(cfg, /MOCHI_BT_NAME "Mochi"/);
  assert.doesNotMatch(cfg, /PIN_DF_RX/); // DFPlayer pins only when DFPlayer is used
  assert.match(r.files['display.h']!, /U8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2\(U8G2_R0, MOCHI_RST_PIN, PIN_SCL, PIN_SDA\)/);
});

test('DevKit example: SH1106 class, capacitive touch (v1 polarity), DFPlayer on Serial1', () => {
  const r = gen(loadExample('esp32-devkit-sh1106.json'));
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.match(r.files['display.h']!, /U8G2_SH1106_128X64_NONAME_F_HW_I2C/);
  assert.match(r.files['config.h']!, /MOCHI_TOUCH_CAP_TOUCHED\(v\) \(\(v\) < MOCHI_TOUCH_THRESHOLD\)/);
  assert.match(r.files['config.h']!, /PIN_DF_RX 16/);
  assert.match(r.files['audio.h']!, /DFRobotDFPlayerMini/); assert.match(r.files['audio.h']!, /Serial1/);
  assert.match(r.files['audio.h']!, /MOCHI_TRACKS\[\] PROGMEM = \{ 1, 2, 3 \}/);
});

test('S3 capacitive touch uses the rising-value polarity', () => {
  const c = createDefaultProject('esp32-s3', 'ssd1306-128x64'); c.touch.type = 'capacitive'; c.pins.touch = 5;
  const r = gen(c); assert.ok(r.ok, JSON.stringify(r.issues));
  assert.match(r.files['config.h']!, /\(\(v\) > MOCHI_TOUCH_THRESHOLD\)/);
});

function colourProject(disp: 'st7735' | 'st7789' | 'ili9341'): ProjectConfig {
  const c = createDefaultProject('esp32-c3', disp);
  c.display.width = 64; c.display.height = 64; // keep RGB565 frames small enough to fit
  c.features.clock = false; c.features.navigation = false;
  c.interactions = c.interactions.filter((r) => !(r.action.kind === 'mode' && r.action.mode === 'CLOCK'));
  return c;
}

test('colour display generates the right driver, init and constructor order', () => {
  const small = colourProject('st7735'); const i = colourProject('ili9341');
  const rs = gen(small); assert.ok(rs.ok, JSON.stringify(rs.issues));
  assert.match(rs.files['display.h']!, /Adafruit_ST7735 tft\(&SPI, PIN_CS, PIN_DC, MOCHI_RST_PIN\)/);
  assert.match(rs.files['display.h']!, /initR\(INITR_BLACKTAB\)/);
  assert.match(rs.files['animations.h']!, /RGB565/);
  assert.match(rs.files['src/assets/anim_idle.h']!, /static const uint16_t anim_idle_f0\[\] PROGMEM/);
  const ri = gen(i); assert.ok(ri.ok, JSON.stringify(ri.issues));
  assert.match(ri.files['display.h']!, /Adafruit_ILI9341 tft\(&SPI, PIN_DC, PIN_CS, MOCHI_RST_PIN\)/);
  assert.match(ri.files['libraries.txt']!, /Adafruit ILI9341/);
});

test('generation is blocked by hardware errors, with no files emitted', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64'); c.features.bluetooth = false; c.features.clock = true; c.pins.sda = 14;
  const r = gen(c);
  assert.equal(r.ok, false); assert.deepEqual(r.files, {});
  assert.ok(r.issues.some((x) => x.code === 'PIN_FLASH_RESERVED')); assert.ok(r.issues.some((x) => x.code === 'FEATURE_NEEDS_BLUETOOTH'));
});

test('Chronos on a board without BLE is reported as unsupported, not silently generated', () => {
  const c = createDefaultProject('arduino-uno', 'ssd1306-128x32'); c.features.bluetooth = true;
  const r = gen(c);
  assert.equal(r.ok, false);
  assert.match(r.issues.find((i) => i.code === 'CHRONOS_UNSUPPORTED')!.message, /no Bluetooth/);
});

test('Chronos code only uses functions documented in ChronosESP32 api.md', () => {
  const r = gen(loadExample('esp32-c3-ssd1306.json'));
  const text = ['chronos.h', 'bluetooth.h', 'clock_mode.h', 'navigation.h', 'notifications.h'].map((f) => r.files[f]!).join('\n');
  const documented = new Set(['begin', 'loop', 'isRunning', 'isConnected', 'is24Hour', 'getTime', 'getMinute', 'getNavigation', 'setConnectionCallback', 'setConfigurationCallback', 'setNotificationCallback']);
  const used = [...text.matchAll(/\bwatch\.(\w+)\(/g)].map((m) => m[1]!);
  assert.ok(used.length > 5);
  for (const fn of used) assert.ok(documented.has(fn), `undocumented Chronos call: watch.${fn}()`);
  assert.doesNotMatch(text, /getNavigationIcon/); // declared but not implemented in the library
  const fields = [...text.matchAll(/\bnav\.(\w+)/g)].map((m) => m[1]!);
  const known = new Set(['active', 'isNavigation', 'hasIcon', 'distance', 'duration', 'eta', 'title', 'directions', 'speed', 'icon', 'iconCRC']);
  for (const f of fields) assert.ok(known.has(f), `unknown Navigation field ${f}`);
});

test('custom frame animations are required, converted and embedded', () => {
  const c = createDefaultProject('esp32-c3', 'ssd1306-128x64');
  c.animations[1] = { ...c.animations[1]!, source: { kind: 'frames' } }; // idle
  const missing = gen(c); assert.equal(missing.ok, false);
  assert.ok(missing.issues.some((i) => i.code === 'ASSET_MISSING'));
  const frames = [solid(32, 32, [255, 255, 255, 255]), solid(32, 32, [0, 0, 0, 255])];
  const ok = gen(c, { idle: frames });
  assert.ok(ok.ok, JSON.stringify(ok.issues));
  const idle = ok.files['src/assets/anim_idle.h']!;
  assert.match(idle, /2 frame\(s\)/); assert.match(idle, /anim_idle_f1/);
});

test('mode priorities and return behaviour are generated from config', () => {
  const c = loadExample('esp32-c3-ssd1306.json'); c.modes.priorities.NOTIFICATION = 99; c.modes.returnTo.EXPRESSION = 'idle';
  const r = gen(c); const mm = r.files['mode_manager.h']!;
  assert.match(mm, /MODE_PRIORITY\[MODE_COUNT\] PROGMEM = \{ 0, 50, 20, 10, 30, 99, 60 \}/);
  assert.match(mm, /MODE_RETURN_IDLE\[MODE_COUNT\] PROGMEM = \{ 1, 1, 1, 1, 0, 0, 0 \}/);
});

test('gesture rules: table content, cooldown and tap limits', () => {
  const c = loadExample('esp32-c3-ssd1306.json'); c.interactions[0]!.action.cooldownMs = 1500;
  const it = gen(c).files['interactions.h']!;
  assert.match(it, /MOCHI_RULE_COUNT 5/); assert.match(it, /\{ 1, 0, EXPR_EXPRESSION1, -?\d+, 0, 1500, 255, 0 \},  \/\/ TAP1/);
  assert.match(it, /\{ 5, 0, EXPR_EXPRESSION3, -1, 0, 0, 255, 1 \},  \/\/ LONG/);
  const only = loadExample('esp32-c3-ssd1306.json'); only.interactions = only.interactions.filter((r) => r.gesture === 'TAP1' || r.gesture === 'LONG'); only.features.settings = false; only.features.clock = false;
  const r = gen(only); assert.ok(r.ok, JSON.stringify(r.issues));
  assert.match(r.files['config.h']!, /MOCHI_MAX_TAPS 1/); // single tap fires immediately (no multi-tap wait)
});

test('memory: frame data is exact; overflow is reported', () => {
  const r = gen(loadExample('esp32-c3-ssd1306.json'));
  const assetItem = r.memory!.items.find((i) => i.label.startsWith('Animation frame data'))!;
  assert.equal(assetItem.confidence, 'exact');
  assert.ok(assetItem.flashBytes > 0);
  assert.ok(r.memory!.flashBytes < r.memory!.flashBudget);

  // 200 full-size frames cannot fit an Uno: exact asset size alone exceeds flash -> hard error
  const c = createDefaultProject('arduino-uno', 'ssd1306-128x64'); delete c.introAnimationId;
  c.animations[1] = { ...c.animations[1]!, source: { kind: 'frames' } };
  const big = gen(c, { idle: Array.from({ length: 40 }, () => solid(128, 64, [255, 255, 255, 255])) });
  assert.equal(big.ok, false);
  assert.ok(big.issues.some((i) => i.code === 'FLASH_OVERFLOW' && i.severity === 'error'));
});

test('memory: heuristic overflow is a warning, high usage is flagged, RAM on AVR', () => {
  const c = createDefaultProject('arduino-uno', 'ssd1306-128x64');
  const e = estimateMemory(c, { assetFlashBytes: 14000, frameCount: 14, soundNoteCount: 0, ruleCount: 5 });
  assert.ok(e.issues.some((i) => i.code === 'FLASH_LIKELY_OVERFLOW' || i.code === 'FLASH_HIGH'));
  assert.ok(!e.issues.some((i) => i.severity === 'error'));
  const ram = e.items.find((i) => i.label.includes('page buffer'))!;
  assert.equal(ram.ramBytes, 128); assert.equal(ram.confidence, 'exact');
  const esp = estimateMemory(loadExample('esp32-c3-ssd1306.json'), { assetFlashBytes: 40000, frameCount: 40, soundNoteCount: 9, ruleCount: 5 });
  assert.equal(esp.items.find((i) => i.label.includes('frame buffer'))!.ramBytes, 1024);
  assert.equal(esp.status, 'ok');
});

test('output is deterministic', () => {
  const a = gen(loadExample('esp32-devkit-sh1106.json')), b = gen(loadExample('esp32-devkit-sh1106.json'));
  assert.deepEqual(a.files, b.files);
  assert.deepEqual(Object.keys(a.files), [...Object.keys(a.files)].sort());
});

test('README states the firmware is not compiled and lists warnings', () => {
  const r = gen(loadExample('esp32-devkit-sh1106.json'));
  const md = r.files['README.md']!;
  assert.match(md, /NOT compiled and NOT hardware-tested/);
  assert.match(md, /arduino-cli compile --fqbn esp32:esp32:esp32 /);
  assert.match(md, /PIN_STRAPPING|None\./);
});

// ---- C++ syntax check of the generated sketches against API stubs (needs g++; skipped otherwise) ----
const hasGpp = spawnSync('g++', ['--version']).status === 0;
function syntaxCheck(label: string, c: ProjectConfig, assets?: Record<string, RawFrame[]>) {
  test(`C++ syntax check (stubbed Arduino/library API): ${label}`, { skip: hasGpp ? false : 'g++ not installed' }, () => {
    const r = gen(c, assets); assert.ok(r.ok, JSON.stringify(r.issues));
    const dir = mkdtempSync(join(tmpdir(), 'mochi-'));
    try {
      for (const [p, content] of Object.entries(r.files)) { const full = join(dir, p); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, content); }
      const res = spawnSync('g++', ['-std=c++17', '-fsyntax-only', '-Wall', '-Wextra', '-Wno-unused-function', '-Wno-unused-variable', `-I${join(ROOT, 'tests', 'stubs')}`, '-x', 'c++', join(dir, 'Mochi_Firmware.ino')], { encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr.slice(0, 3000));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
syntaxCheck('ESP32-C3 example', loadExample('esp32-c3-ssd1306.json'));
syntaxCheck('ESP32 DevKit example (capacitive touch + DFPlayer)', loadExample('esp32-devkit-sh1106.json'));
syntaxCheck('Arduino Uno example (AVR, page mode, EEPROM)', loadExample('arduino-uno-ssd1306-128x32.json'));
for (const disp of ['st7735', 'st7789', 'ili9341'] as const) {
  const c = colourProject(disp);
  syntaxCheck(`C3 + ${disp} (colour, RGB565)`, c);
}
{
  const c = createDefaultProject('esp32-s3', 'ssd1309-128x64'); c.touch.type = 'capacitive'; c.pins.touch = 5;
  c.audio = { driver: 'active' }; c.sounds = [{ id: 'beep', name: 'beep', notes: [{ freq: 1, ms: 100 }] }]; c.expressions[0]!.soundId = 'beep';
  syntaxCheck('S3 + SSD1309, capacitive, active buzzer', c);
}
{
  const c = createDefaultProject('arduino-mega', 'ssd1306-128x64'); c.audio = { driver: 'dfplayer' }; c.sounds = [{ id: 'hi', name: 'hi', track: 1 }];
  syntaxCheck('Mega + DFPlayer (SoftwareSerial)', c);
}

// ---- Behavioural test: compile and RUN the generated gesture detector + mode manager on the host ----
test('generated gesture detector and mode manager behave correctly (host-compiled, simulated clock)', { skip: hasGpp ? false : 'g++ not installed' }, () => {
  const c = loadExample('esp32-c3-ssd1306.json'); // multiTapWindow 350 ms, long press 700 ms, debounce 30 ms, max tap 4
  const r = gen(c); assert.ok(r.ok);
  const dir = mkdtempSync(join(tmpdir(), 'mochi-run-'));
  try {
    for (const [p, content] of Object.entries(r.files)) { const full = join(dir, p); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, content); }
    const exe = join(dir, 'harness');
    const cc = spawnSync('g++', ['-std=c++17', '-O0', '-Wno-unused-function', `-I${join(ROOT, 'tests', 'stubs')}`, `-I${dir}`, join(ROOT, 'tests', 'harness', 'gesture_mode.cpp'), '-o', exe], { encoding: 'utf8' });
    assert.equal(cc.status, 0, cc.stderr.slice(0, 3000));
    const out = spawnSync(exe, { encoding: 'utf8' }).stdout.trim().split('\n');
    const kv = Object.fromEntries(out.map((l) => l.split(/=(.*)/s).slice(0, 2) as [string, string]));
    assert.equal(kv.single, '1,');
    assert.equal(kv.double, '2,');
    assert.equal(kv.triple, '3,');
    assert.equal(kv.quad_immediate, '4,');
    assert.equal(kv.long, '5,');
    assert.equal(kv.tap_then_long, '5,');     // no stray TAP1
    assert.equal(kv.bounce, '');              // bounce filtered out
    assert.equal(kv.prio, 'expr_over_notif=0 settings_over_notif=1 now=6');
    assert.equal(kv.during_expr, '2'); assert.equal(kv.after_expr, '3');      // EXPRESSION then back to CLOCK
    assert.equal(kv.after_clock_end, '0');
    assert.equal(kv.nav_ended_while_hidden, '0');                              // did not return to the finished navigation
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
