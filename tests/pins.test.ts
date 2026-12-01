import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProject } from '../src/schema.js';
import { validatePins, validateProject } from '../src/validate.js';
import type { ProjectConfig } from '../src/types.js';

const codes = (c: ProjectConfig, sev?: string) => validatePins(c).filter((i) => !sev || i.severity === sev).map((i) => i.code);
const base = (board: Parameters<typeof createDefaultProject>[0], display: Parameters<typeof createDefaultProject>[1] = 'ssd1306-128x64') => createDefaultProject(board, display);

test('default projects have no pin errors on every board', () => {
  for (const b of ['esp32-devkit-v1', 'esp32-c3', 'esp32-s2', 'esp32-s3', 'arduino-uno', 'arduino-nano', 'arduino-mega'] as const)
    for (const d of ['ssd1306-128x64', 'st7789'] as const) assert.deepEqual(codes(base(b, d), 'error'), [], `${b}/${d}`);
});

test('ESP32 DevKit: flash pins GPIO6-11 are rejected', () => {
  const c = base('esp32-devkit-v1'); c.pins.buzzer = 9; c.audio = { driver: 'passive' };
  const i = validatePins(c).find((x) => x.code === 'PIN_FLASH_RESERVED');
  assert.ok(i); assert.match(i.message, /GPIO9/); assert.match(i.message, /SPI flash/);
});

test('ESP32 DevKit: input-only GPIO34-39 cannot drive outputs but can be inputs', () => {
  const c = base('esp32-devkit-v1'); c.audio = { driver: 'active' }; c.pins.buzzer = 34;
  assert.ok(codes(c, 'error').includes('PIN_INPUT_ONLY'));
  const t = base('esp32-devkit-v1'); t.pins.touch = 34;
  assert.ok(!codes(t, 'error').includes('PIN_INPUT_ONLY'));
  const i2c = base('esp32-devkit-v1'); i2c.pins.sda = 35;
  assert.ok(codes(i2c, 'error').includes('PIN_INPUT_ONLY'));
});

test('strapping pins warn (not error) and explain why', () => {
  const c = base('esp32-devkit-v1'); c.pins.touch = 12;
  const i = validatePins(c).find((x) => x.code === 'PIN_STRAPPING')!;
  assert.equal(i.severity, 'warning'); assert.match(i.message, /GPIO12/); assert.match(i.message, /LOW at boot/);
});

test('nonexistent pins and duplicates', () => {
  const c = base('esp32-devkit-v1'); c.pins.touch = 24;
  assert.ok(codes(c, 'error').includes('PIN_NONEXISTENT'));
  const d = base('esp32-devkit-v1'); d.pins.touch = d.pins.sda;
  const dup = validatePins(d).find((x) => x.code === 'PIN_DUPLICATE')!;
  assert.match(dup.message, /GPIO21/);
  const e = base('esp32-c3'); e.pins.sda = 99;
  assert.ok(codes(e, 'error').includes('PIN_NONEXISTENT'));
});

test('ESP32-C3: no capacitive touch peripheral; flash pins 12-17 reserved; USB and UART0 warn', () => {
  const c = base('esp32-c3'); c.touch.type = 'capacitive';
  assert.ok(codes(c, 'error').includes('TOUCH_UNSUPPORTED'));
  const f = base('esp32-c3'); f.pins.touch = 14;
  assert.ok(codes(f, 'error').includes('PIN_FLASH_RESERVED'));
  const u = base('esp32-c3'); u.pins.touch = 18;
  assert.ok(codes(u, 'warning').includes('PIN_USB'));
  const s = base('esp32-c3'); s.pins.touch = 21;
  assert.ok(codes(s, 'warning').includes('PIN_UART0'));
  const g = base('esp32-c3'); g.pins.touch = 9;
  assert.ok(codes(g, 'warning').includes('PIN_STRAPPING'));
});

test('capacitive touch needs a touch-capable pin', () => {
  const c = base('esp32-devkit-v1'); c.touch.type = 'capacitive'; c.pins.touch = 4;
  assert.ok(!codes(c, 'error').includes('PIN_NOT_TOUCH'));
  c.pins.touch = 21;
  assert.ok(codes(c, 'error').includes('PIN_NOT_TOUCH'));
  const s3 = base('esp32-s3'); s3.touch.type = 'capacitive'; s3.pins.touch = 5;
  assert.ok(!codes(s3, 'error').includes('PIN_NOT_TOUCH'));
  s3.pins.touch = 20; assert.ok(codes(s3, 'error').includes('PIN_NOT_TOUCH'));
});

test('ESP32-S2/S3: pins 22-25 do not exist, 26-32 are flash, 33-37 PSRAM warning, S2 GPIO46 input-only', () => {
  const s3 = base('esp32-s3'); s3.pins.touch = 23;
  assert.ok(codes(s3, 'error').includes('PIN_NONEXISTENT'));
  s3.pins.touch = 28; assert.ok(codes(s3, 'error').includes('PIN_FLASH_RESERVED'));
  s3.pins.touch = 35; assert.ok(codes(s3, 'warning').includes('PIN_PSRAM'));
  const s2 = base('esp32-s2'); s2.pins.buzzer = 46; s2.audio = { driver: 'active' };
  assert.ok(codes(s2, 'error').includes('PIN_INPUT_ONLY'));
});

test('AVR: hardware I2C pins are fixed; SPI pins fixed for TFT', () => {
  const c = base('arduino-uno'); c.pins.sda = 4;
  const e = validatePins(c).find((x) => x.code === 'PIN_FIXED_I2C')!;
  assert.match(e.message, /A4/);
  const t = base('arduino-uno', 'st7789'); t.pins.mosi = 5;
  assert.ok(codes(t, 'error').includes('PIN_FIXED_SPI'));
  const m = base('arduino-mega'); m.pins.scl = 19; assert.ok(codes(m, 'error').includes('PIN_FIXED_I2C'));
});

test('AVR: nonexistent pins, UART0 warning, Nano A6/A7 input-only, Mega SoftwareSerial RX restriction', () => {
  const u = base('arduino-uno'); u.pins.touch = 30; assert.ok(codes(u, 'error').includes('PIN_NONEXISTENT'));
  const s = base('arduino-uno'); s.pins.touch = 0; assert.ok(codes(s, 'warning').includes('PIN_UART0'));
  const n = base('arduino-nano'); n.audio = { driver: 'active' }; n.pins.buzzer = 20; assert.ok(codes(n, 'error').includes('PIN_INPUT_ONLY'));
  const m = base('arduino-mega'); m.audio = { driver: 'dfplayer' }; m.pins.dfRx = 3;
  assert.ok(codes(m, 'error').includes('PIN_SOFTSERIAL_RX'));
  m.pins.dfRx = 10; assert.ok(!codes(m, 'error').includes('PIN_SOFTSERIAL_RX'));
});

test('missing required pins are errors; missing RST is only a warning', () => {
  const c = base('esp32-c3'); delete c.pins.sda;
  assert.ok(codes(c, 'error').includes('PIN_MISSING'));
  const t = base('esp32-c3', 'st7789'); delete t.pins.rst;
  assert.ok(!codes(t, 'error').includes('PIN_MISSING')); assert.ok(codes(t, 'warning').includes('PIN_RST_UNSET'));
  const d = base('esp32-c3', 'st7789'); delete d.pins.dc;
  assert.ok(codes(d, 'error').includes('PIN_MISSING'));
});

test('unused roles are not validated (buzzer pin ignored when no buzzer)', () => {
  const c = base('esp32-devkit-v1'); c.pins.buzzer = 9; // flash pin, but audio.driver is none
  assert.deepEqual(codes(c, 'error'), []);
});

test('Chronos is rejected on boards without BLE (S2, AVR) and accepted on ESP32/C3/S3', () => {
  for (const b of ['esp32-s2', 'arduino-uno', 'arduino-mega', 'arduino-nano'] as const) {
    const c = base(b); c.features.bluetooth = true;
    assert.ok(validateProject(c).some((i) => i.code === 'CHRONOS_UNSUPPORTED' && i.severity === 'error'), b);
  }
  for (const b of ['esp32-devkit-v1', 'esp32-c3', 'esp32-s3'] as const)
    assert.ok(!validateProject(base(b)).some((i) => i.code === 'CHRONOS_UNSUPPORTED'), b);
});

test('colour displays on AVR and ESP32 produce informational notes', () => {
  assert.ok(codes(base('arduino-uno', 'st7789'), 'warning').includes('TFT_ON_AVR'));
  assert.ok(validatePins(base('esp32-c3', 'st7735')).some((i) => i.code === 'ST7735_TAB'));
  assert.ok(validatePins(base('esp32-c3', 'st7789')).some((i) => i.code === 'TFT_NO_BRIGHTNESS'));
});

test('project-level validation: references, conflicts, loop durations', () => {
  const c = base('esp32-c3');
  c.interactions.push({ gesture: 'TAP1', action: { kind: 'expression', expressionId: 'expression1', cooldownMs: 0, transition: 'cut' } });
  assert.ok(validateProject(c).some((i) => i.code === 'GESTURE_CONFLICT'));
  const d = base('esp32-c3'); d.expressions[0]!.animationId = 'nope';
  assert.ok(validateProject(d).some((i) => i.code === 'REF_ANIMATION'));
  const e = base('esp32-c3'); delete e.expressions[0]!.durationMs;
  assert.ok(validateProject(e).some((i) => i.code === 'EXPR_LOOP_NEEDS_DURATION'));
  const f = base('esp32-c3'); f.interactions[2]!.action.mode = 'NOTIFICATION';
  assert.ok(validateProject(f).some((i) => i.code === 'MODE_NOT_TRIGGERABLE'));
  const g = base('esp32-c3'); g.display.width = 100;
  assert.ok(validateProject(g).some((i) => i.code === 'DISPLAY_FIXED_SIZE'));
  const h = base('arduino-uno'); h.audio = { driver: 'passive' }; h.sounds = [{ id: 's', name: 's' }];
  assert.ok(validateProject(h).some((i) => i.code === 'SOUND_NOTES'));
});
