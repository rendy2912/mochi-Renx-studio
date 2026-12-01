import type { Issue, ProjectConfig, PinMap, GestureName } from './types.js';
import { getBoard, getDisplay, type BoardProfile } from './hardware.js';
import { MODES } from './schema.js';

type Dir = 'in' | 'out' | 'io';
interface Role { key: keyof PinMap; label: string; dir: Dir; required: boolean }

const issue = (severity: Issue['severity'], code: string, message: string, path?: string): Issue => ({ severity, code, message, path });
const pinLabel = (b: BoardProfile, n: number) => (b.arch === 'esp32' ? `GPIO${n}` : n >= 14 && n <= 19 ? `pin ${n} (A${n - 14})` : `pin ${n}`);

/** Which pin roles the configuration needs. */
export function requiredRoles(c: ProjectConfig): Role[] {
  const d = getDisplay(c.display.id);
  const r: Role[] = [];
  if (d?.bus === 'i2c') r.push({ key: 'sda', label: 'I2C SDA', dir: 'io', required: true }, { key: 'scl', label: 'I2C SCL', dir: 'io', required: true });
  if (d?.bus === 'spi') {
    r.push({ key: 'mosi', label: 'SPI MOSI', dir: 'out', required: true }, { key: 'sck', label: 'SPI SCK', dir: 'out', required: true },
      { key: 'cs', label: 'display CS', dir: 'out', required: true }, { key: 'dc', label: 'display DC', dir: 'out', required: true },
      { key: 'rst', label: 'display RST', dir: 'out', required: false }, { key: 'miso', label: 'SPI MISO', dir: 'in', required: false });
  }
  if (c.touch.type !== 'none') r.push({ key: 'touch', label: 'touch input', dir: 'in', required: true });
  if (c.audio.driver === 'passive' || c.audio.driver === 'active') r.push({ key: 'buzzer', label: 'buzzer', dir: 'out', required: true });
  if (c.audio.driver === 'dfplayer') r.push({ key: 'dfRx', label: 'DFPlayer RX (MCU receives)', dir: 'in', required: true }, { key: 'dfTx', label: 'DFPlayer TX (MCU transmits)', dir: 'out', required: true });
  return r;
}

/** Board-specific pin and peripheral validation. Pure function of the config. */
export function validatePins(c: ProjectConfig): Issue[] {
  const out: Issue[] = [];
  const b = getBoard(c.board); const d = getDisplay(c.display.id);
  if (!b || !d) return [issue('error', 'UNKNOWN_HARDWARE', 'Unknown board or display.')];
  const used = new Map<number, string>();

  for (const role of requiredRoles(c)) {
    const pin = c.pins[role.key]; const path = `pins.${role.key}`;
    if (pin === undefined) {
      if (role.required) out.push(issue('error', 'PIN_MISSING', `No pin assigned for ${role.label}.`, path));
      else if (role.key === 'rst') out.push(issue('warning', 'PIN_RST_UNSET', 'Display RST is not assigned. Only do this if the module resets itself (or RST is tied to the MCU reset line).', path));
      continue;
    }
    const L = pinLabel(b, pin);
    if (!b.validPins.has(pin)) { out.push(issue('error', 'PIN_NONEXISTENT', `${L} (${role.label}) does not exist on ${b.name}.`, path)); continue; }
    if (b.flashReserved.has(pin)) { out.push(issue('error', 'PIN_FLASH_RESERVED', `${L} (${role.label}) is connected to the SPI flash on ${b.name} and cannot be used.`, path)); continue; }
    if (b.inputOnly.has(pin) && role.dir !== 'in') out.push(issue('error', 'PIN_INPUT_ONLY', `${L} (${role.label}) is input-only on ${b.name} and cannot drive an output.`, path));
    const strap = b.strapping.get(pin);
    if (strap) out.push(issue('warning', 'PIN_STRAPPING', `${L} (${role.label}) is a strapping pin on ${b.name}: ${strap}. It usually works, but external circuitry can stop the board booting.`, path));
    if (b.usb.has(pin)) out.push(issue('warning', 'PIN_USB', `${L} (${role.label}) is the native USB D+/D- pin on ${b.name}. Using it disables USB serial/upload on that port.`, path));
    if (b.uart0.has(pin)) out.push(issue('warning', 'PIN_UART0', `${L} (${role.label}) is used by UART0 (USB-serial/upload and boot log). Connected hardware can break uploads and Serial output.`, path));
    if (b.psram.has(pin)) out.push(issue('warning', 'PIN_PSRAM', `${L} (${role.label}) is used for flash/PSRAM on ${b.name} modules that include PSRAM; check your module before using it.`, path));
    const prev = used.get(pin);
    if (prev) out.push(issue('error', 'PIN_DUPLICATE', `${L} is assigned to both ${prev} and ${role.label}.`, path));
    else used.set(pin, role.label);

    // Fixed-function checks (AVR hardware peripherals)
    if (b.i2c.fixed && role.key === 'sda' && pin !== b.i2c.sda) out.push(issue('error', 'PIN_FIXED_I2C', `${b.name} hardware I2C SDA is fixed to ${pinLabel(b, b.i2c.sda)}; got ${L}.`, path));
    if (b.i2c.fixed && role.key === 'scl' && pin !== b.i2c.scl) out.push(issue('error', 'PIN_FIXED_I2C', `${b.name} hardware I2C SCL is fixed to ${pinLabel(b, b.i2c.scl)}; got ${L}.`, path));
    if (b.spi.fixed && role.key === 'mosi' && pin !== b.spi.mosi) out.push(issue('error', 'PIN_FIXED_SPI', `${b.name} hardware SPI MOSI is fixed to ${pinLabel(b, b.spi.mosi)}; got ${L}.`, path));
    if (b.spi.fixed && role.key === 'sck' && pin !== b.spi.sck) out.push(issue('error', 'PIN_FIXED_SPI', `${b.name} hardware SPI SCK is fixed to ${pinLabel(b, b.spi.sck)}; got ${L}.`, path));
    if (b.spi.fixed && role.key === 'miso' && pin !== b.spi.miso) out.push(issue('error', 'PIN_FIXED_SPI', `${b.name} hardware SPI MISO is fixed to ${pinLabel(b, b.spi.miso)}; got ${L}.`, path));
    if (role.key === 'dfRx' && b.softSerialRx && !b.softSerialRx.has(pin)) out.push(issue('error', 'PIN_SOFTSERIAL_RX', `${L} cannot receive SoftwareSerial data on ${b.name}. Use one of: ${[...b.softSerialRx].join(', ')}.`, path));
    if (role.key === 'buzzer' && c.audio.driver === 'passive' && b.toneTimerPins.has(pin)) out.push(issue('warning', 'PIN_TONE_PWM', `tone() on ${b.name} uses a timer that also drives PWM on ${[...b.toneTimerPins].join('/')}; avoid analogWrite on those pins.`, path));
    if (role.key === 'touch' && c.touch.type === 'capacitive') {
      if (!b.touchPins) continue;
      if (!b.touchPins.has(pin)) out.push(issue('error', 'PIN_NOT_TOUCH', `${L} has no capacitive touch channel on ${b.name}. Touch-capable pins: ${[...b.touchPins].join(', ')}.`, path));
    }
  }

  // Feature/peripheral support
  if (c.touch.type === 'capacitive' && !b.touchPins) out.push(issue('error', 'TOUCH_UNSUPPORTED', `${b.name} has no built-in capacitive touch peripheral. Use a TTP223 module (touch.type "ttp223") instead.`, 'touch.type'));
  if (c.touch.type === 'capacitive' && b.touchPins) out.push(issue('info', 'TOUCH_CALIBRATE', `Capacitive touch threshold (${c.touch.threshold}) depends on your wiring/pad size; read touchRead() on your pad and tune touch.threshold.`, 'touch.threshold'));
  if (c.touch.type === 'none') out.push(issue('warning', 'NO_INPUT', 'No touch input is configured: the device can only show the intro and idle animation, notifications and navigation.', 'touch.type'));
  if (c.audio.driver === 'passive' && b.arch === 'esp32') out.push(issue('info', 'ESP32_TONE_CORE3', 'Passive buzzer output uses tone(), which requires arduino-esp32 core 3.0 or newer.', 'audio.driver'));
  if (d.kind === 'color' && b.arch === 'avr') out.push(issue('warning', 'TFT_ON_AVR', `${d.name} on ${b.name}: full-colour frames are very large (RGB565 = 2 bytes/pixel). Expect to fit only a handful of frames; see the memory estimate.`, 'display.id'));
  if (d.kind === 'color') out.push(issue('info', 'TFT_NO_BRIGHTNESS', 'Colour TFT backlight is not controlled by the firmware: the Brightness setting has no effect (invert works).', 'display.id'));
  if (d.kind === 'color' && d.library === 'adafruit-st7735') out.push(issue('info', 'ST7735_TAB', 'ST7735 panels differ in init "tab" variant; the generator uses INITR_BLACKTAB. If colours/offsets look wrong, change it in display.h.', 'display.id'));
  return out;
}

const id = (list: { id: string }[], x: string | undefined) => (x === undefined ? true : list.some((i) => i.id === x));

/** Full project validation: pins, feature support, cross-references. Errors block firmware generation. */
export function validateProject(c: ProjectConfig, assets: Record<string, unknown> = {}): Issue[] {
  const out: Issue[] = [...validatePins(c)];
  const b = getBoard(c.board); const d = getDisplay(c.display.id);
  if (!b || !d) return out;
  const err = (code: string, msg: string, path?: string) => out.push(issue('error', code, msg, path));
  const warn = (code: string, msg: string, path?: string) => out.push(issue('warning', code, msg, path));

  // Display size
  if ((c.display.width !== undefined || c.display.height !== undefined) && !d.resizable) err('DISPLAY_FIXED_SIZE', `${d.name} has a fixed ${d.width}x${d.height} resolution; remove display.width/height.`, 'display');
  const W = c.display.width ?? d.width, H = c.display.height ?? d.height;
  if (W < 16 || H < 16 || W > 480 || H > 480) err('DISPLAY_SIZE', `Display size ${W}x${H} is out of range (16..480).`, 'display');

  // Bluetooth / Chronos
  const needsBle = c.features.bluetooth || c.features.clock || c.features.navigation || c.features.notifications;
  if (needsBle && !b.hasBle) {
    const why = b.arch === 'avr' ? 'has no Bluetooth hardware' : 'has no Bluetooth LE radio';
    err('CHRONOS_UNSUPPORTED', `${b.name} ${why}; ChronosESP32 needs an ESP32 with BLE (ESP32, ESP32-C3 or ESP32-S3). Disable bluetooth, clock, navigation and notifications for this board.`, 'features');
  }
  if ((c.features.clock || c.features.navigation || c.features.notifications) && !c.features.bluetooth) err('FEATURE_NEEDS_BLUETOOTH', 'Clock, navigation and notifications receive their data through Chronos; enable features.bluetooth.', 'features');
  const name = c.bluetooth.deviceName;
  if (c.features.bluetooth && (!name || name.length > 24 || !/^[\x20-\x7e]+$/.test(name))) err('BT_NAME', 'bluetooth.deviceName must be 1-24 printable ASCII characters.', 'bluetooth.deviceName');
  if (c.features.navigation && H < 48) warn('NAV_ICON_HIDDEN', `Chronos navigation icons are 48x48 px and will not fit on a ${W}x${H} display; the icon is hidden and only text is shown.`, 'features.navigation');
  if (c.features.navigation) out.push(issue('info', 'NAV_NO_TURN_ENUM', 'Chronos supplies the manoeuvre as a 48x48 icon bitmap plus text strings, not a turn-direction value, so left/right/straight arrows come from the icon itself.', 'features.navigation'));

  // References
  const anims = c.animations;
  if (!id(anims, c.idleAnimationId)) err('REF_ANIMATION', `idleAnimationId "${c.idleAnimationId}" does not match any animation.`, 'idleAnimationId');
  if (!id(anims, c.introAnimationId)) err('REF_ANIMATION', `introAnimationId "${c.introAnimationId}" does not match any animation.`, 'introAnimationId');
  const idle = anims.find((a) => a.id === c.idleAnimationId);
  if (idle && !idle.loop) warn('IDLE_NOT_LOOPING', 'The idle animation is not looping; it will freeze on its last frame.', 'idleAnimationId');
  for (const k of ['clock', 'navigation', 'notifications'] as const) {
    if (!id(anims, c[k].animationId)) err('REF_ANIMATION', `${k}.animationId "${c[k].animationId}" does not match any animation.`, `${k}.animationId`);
    if (c[k].animationId && c[k].animationMs === 0) warn('ENTER_ANIM_ZERO', `${k}.animationId is set but animationMs is 0, so it will never be shown.`, `${k}.animationMs`);
  }
  const ids = [...c.sounds.map((s) => s.id)];
  if (new Set(ids).size !== ids.length) err('ID_DUPLICATE', 'Duplicate sound id.', 'sounds');
  if (new Set(c.expressions.map((e) => e.id)).size !== c.expressions.length) err('ID_DUPLICATE', 'Duplicate expression id.', 'expressions');

  // Audio
  const drv = c.audio.driver;
  c.sounds.forEach((s, i) => {
    const p = `sounds[${i}]`;
    if (drv === 'none') { warn('SOUND_UNUSED', `Sound "${s.id}" is defined but audio.driver is "none"; it will not be generated.`, p); return; }
    if (drv === 'dfplayer') {
      if (!Number.isInteger(s.track) || (s.track as number) < 1 || (s.track as number) > 255) err('SOUND_TRACK', `Sound "${s.id}" needs a DFPlayer track number between 1 and 255.`, `${p}.track`);
    } else {
      if (!s.notes?.length) err('SOUND_NOTES', `Sound "${s.id}" needs at least one note for a ${drv} buzzer.`, `${p}.notes`);
      else if (s.notes.length > 32) err('SOUND_NOTES', `Sound "${s.id}" has ${s.notes.length} notes; the maximum is 32.`, `${p}.notes`);
      s.notes?.forEach((n, j) => {
        if (!Number.isInteger(n.freq) || n.freq < 0 || n.freq > 20000 || !Number.isInteger(n.ms) || n.ms < 1 || n.ms > 5000) err('SOUND_NOTE', `Sound "${s.id}" note ${j}: freq must be 0-20000 Hz (0 = rest) and ms 1-5000.`, `${p}.notes[${j}]`);
      });
    }
  });
  if (drv === 'active') out.push(issue('info', 'ACTIVE_BUZZER', 'Active buzzers have a fixed pitch: note frequencies are ignored (freq > 0 = beep on, 0 = rest).', 'audio.driver'));
  if (drv === 'passive' || drv === 'active') out.push(issue('info', 'BUZZER_VOLUME', 'Buzzers have no volume control: the Volume setting acts as mute (0) / on (>0).', 'audio.driver'));
  if (drv === 'dfplayer') out.push(issue('info', 'DFPLAYER_FILES', 'DFPlayer files must be on its microSD card, named 0001.mp3, 0002.mp3 ... in the card root, with numbers matching the sound track values.', 'audio.driver'));
  const soundRefs: [string | undefined, string][] = [[c.audio.startupSoundId, 'audio.startupSoundId'], [c.notifications.soundId, 'notifications.soundId'], [c.settings.soundId, 'settings.soundId']];
  c.expressions.forEach((e, i) => soundRefs.push([e.soundId, `expressions[${i}].soundId`]));
  c.interactions.forEach((r, i) => soundRefs.push([r.action.soundId, `interactions[${i}].action.soundId`]));
  for (const [sid, path] of soundRefs) if (sid !== undefined && !id(c.sounds, sid)) err('REF_SOUND', `${path} "${sid}" does not match any sound.`, path);
  if (drv === 'none' && soundRefs.some(([s]) => s !== undefined)) warn('SOUND_NO_DRIVER', 'Sounds are assigned but audio.driver is "none"; no audio code will be generated.', 'audio.driver');

  // Expressions
  c.expressions.forEach((e, i) => {
    const a = anims.find((x) => x.id === e.animationId);
    if (!a) err('REF_ANIMATION', `Expression "${e.id}" references unknown animation "${e.animationId}".`, `expressions[${i}].animationId`);
    else if (a.loop && !e.durationMs) err('EXPR_LOOP_NEEDS_DURATION', `Expression "${e.id}" uses looping animation "${a.id}" so durationMs is required (otherwise it would never end).`, `expressions[${i}].durationMs`);
  });

  // Interactions
  const seen = new Set<GestureName>();
  const settingsGestures = new Set<GestureName>(c.features.settings ? [c.settings.nextGesture, c.settings.changeGesture, c.settings.exitGesture] : []);
  if (c.features.settings && settingsGestures.size < 3) err('SETTINGS_GESTURE_CONFLICT', 'settings.nextGesture, changeGesture and exitGesture must be three different gestures.', 'settings');
  c.interactions.forEach((r, i) => {
    const p = `interactions[${i}]`;
    if (seen.has(r.gesture)) err('GESTURE_CONFLICT', `Gesture ${r.gesture} is bound more than once; each gesture can have one action.`, `${p}.gesture`);
    seen.add(r.gesture);
    if (c.touch.type === 'none') return;
    if (r.action.kind === 'expression') {
      if (!c.expressions.some((e) => e.id === r.action.expressionId)) err('REF_EXPRESSION', `${p} references unknown expression "${r.action.expressionId}".`, `${p}.action.expressionId`);
    } else {
      const m = r.action.mode;
      if (!m || !MODES.includes(m)) err('REF_MODE', `${p}.action.mode must be one of ${MODES.join(', ')}.`, `${p}.action.mode`);
      else if (m === 'IDLE' || m === 'INTRO' || m === 'EXPRESSION' || m === 'NOTIFICATION') err('MODE_NOT_TRIGGERABLE', `${p}: mode ${m} cannot be opened by a gesture (use an expression action for animations).`, `${p}.action.mode`);
      else if (m === 'SETTINGS' && !c.features.settings) err('FEATURE_DISABLED', `${p} opens SETTINGS but features.settings is disabled.`, `${p}.action.mode`);
      else if (m === 'CLOCK' && !c.features.clock) err('FEATURE_DISABLED', `${p} opens CLOCK but features.clock is disabled.`, `${p}.action.mode`);
      else if (m === 'NAVIGATION') err('MODE_NOT_TRIGGERABLE', `${p}: NAVIGATION is entered automatically when Chronos reports active navigation.`, `${p}.action.mode`);
    }
  });
  if (c.features.settings) {
    if (c.touch.type === 'none') err('SETTINGS_NO_INPUT', 'Settings menu needs a touch input.', 'features.settings');
    const hasOpen = c.interactions.some((r) => r.action.kind === 'mode' && r.action.mode === 'SETTINGS');
    if (!hasOpen && c.touch.type !== 'none') warn('SETTINGS_UNREACHABLE', 'features.settings is on but no gesture opens SETTINGS, so the menu can never be reached.', 'interactions');
  }
  if (c.features.settings && !c.settings.items.includes('save')) warn('SETTINGS_NO_SAVE', 'The settings menu has no "save" item; changes can never be persisted.', 'settings.items');
  if (c.features.settings && c.settings.items.includes('bluetooth') && !c.features.bluetooth) warn('SETTINGS_BT_ITEM', '"bluetooth" settings item is ignored because features.bluetooth is off.', 'settings.items');
  if (c.features.settings && c.settings.items.includes('volume') && drv === 'none') warn('SETTINGS_VOL_ITEM', '"volume" settings item is ignored because audio.driver is "none".', 'settings.items');

  // Modes
  const pr = c.modes.priorities;
  if (pr.IDLE !== 0 && MODES.some((m) => m !== 'IDLE' && pr[m] <= pr.IDLE)) warn('MODE_PRIORITY_IDLE', 'IDLE should have the lowest priority so other modes can interrupt it.', 'modes.priorities.IDLE');
  if (pr.SETTINGS < pr.NOTIFICATION) warn('MODE_PRIORITY_SETTINGS', 'Notifications have higher priority than SETTINGS: a notification will interrupt the settings menu and discard unsaved changes.', 'modes.priorities');

  // Assets
  for (const a of anims) if (a.source.kind === 'frames' && !(assets[a.id] as unknown[] | undefined)?.length) err('ASSET_MISSING', `Animation "${a.id}" uses custom frames but none were supplied.`, `animations.${a.id}`);
  return out;
}

export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.severity === 'error');
