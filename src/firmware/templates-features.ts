import type { Issue } from '../types.js';
import type { MemoryEstimate } from '../memory.js';
import { ENGINE_VERSION, headerBanner, GESTURE_ID, type Ctx } from './templates-core.js';

const up = (s: string) => s.toUpperCase();
const sndRef = (x: Ctx, id?: string) => (id !== undefined ? x.soundIndex.get(id) ?? -1 : -1);

/** Integration layer for ChronosESP32 v1.9.x. Only calls functions documented in the library's api.md. */
export function chronosH(x: Ctx): string {
  return `${headerBanner(x, 'chronos.h')}#pragma once
#include "config.h"
#include <ChronosESP32.h>

// Uses only API documented in ChronosESP32 api.md (v1.9.x): ChronosESP32(String name), setConnectionCallback,
// setNotificationCallback, setConfigurationCallback, begin(), loop(), isRunning(), getNavigation(), getTime(format).
// Callbacks run on the BLE task, so they only set flags/copy data; the main loop consumes them.
static ChronosESP32 watch(MOCHI_BT_NAME);

static volatile bool gChronosConnected = false;
static volatile bool gTimeSynced = false;   // set after the Chronos app sets the RTC (CF_TIME, a == 1)
static volatile bool gNavDirty = false;     // navigation data or icon changed
${x.hasNotif ? `
// Notification hand-off: the BLE callback fills the 'In' strings only while nothing is pending; the main loop copies
// them out and clears the flag. Notifications arriving while one is pending are dropped (Chronos still keeps its own buffer).
static String gNotifInApp, gNotifInTitle, gNotifInText;
static volatile bool gNotifPending = false;
static void chronosNotificationCb(Notification n) {
  if (gNotifPending) return;
  gNotifInApp = n.app; gNotifInTitle = n.title; gNotifInText = n.message;
  gNotifPending = true;
}` : ''}

static void chronosConnectionCb(bool state) { gChronosConnected = state; }
static void chronosConfigCb(Config config, uint32_t a, uint32_t b) {
  (void)b;
  switch (config) {
    case CF_TIME: if (a == 1) gTimeSynced = true; break;
    case CF_NAV_DATA:
    case CF_NAV_ICON: gNavDirty = true; break;
    default: break;
  }
}
// Callbacks must be registered before watch.begin() (see bluetooth.h).
static void chronosRegisterCallbacks() {
  watch.setConnectionCallback(chronosConnectionCb);
  watch.setConfigurationCallback(chronosConfigCb);
${x.hasNotif ? '  watch.setNotificationCallback(chronosNotificationCb);' : ''}
}
`;
}

export function bluetoothH(x: Ctx): string {
  return `${headerBanner(x, 'bluetooth.h')}#pragma once
#include "config.h"
#include "chronos.h"

// Bluetooth on/off is applied at boot: when disabled in settings, watch.begin() is never called and no BLE stack starts.
// Changing the setting in the menu saves it and restarts the board, because the Chronos docs do not describe
// re-starting BLE at runtime after stop().
static void btBegin() {
  chronosRegisterCallbacks();
  if (gSettings.bluetooth) watch.begin();
}
static void btLoop() { if (watch.isRunning()) watch.loop(); }
static const char* btStatusText() { return !gSettings.bluetooth ? "Bluetooth off" : gChronosConnected ? "Connected" : "Waiting for phone"; }
`;
}

export function clockModeH(x: Ctx): string {
  const c = x.c;
  const force = c.clock.format === '24h' ? 1 : c.clock.format === '12h' ? 2 : 0;
  const anim = c.clock.animationId && c.clock.animationMs > 0;
  return `${headerBanner(x, 'clock_mode.h')}#pragma once
#include "config.h"
#include "display.h"
#include "mode_manager.h"
#include "animations.h"
#include "chronos.h"
#include "bluetooth.h"

#define MOCHI_CLOCK_FORCE ${force}  // 0 = follow Chronos 12/24h setting, 1 = 24h, 2 = 12h
#define MOCHI_CLOCK_COMPACT ${c.clock.layout === 'compact' ? 1 : 0}
#define MOCHI_CLOCK_DATE ${c.clock.showDate ? 1 : 0}
${anim ? `#define MOCHI_CLOCK_ANIM_MS ${c.clock.animationMs}` : ''}

static void clockDraw() {
${anim ? '  if (modeElapsed() < MOCHI_CLOCK_ANIM_MS) { animDraw(); return; }' : ''}
  if (!gTimeSynced) {
    displayTextCentered(DISPLAY_HEIGHT / 2 - displayLineHeight(1), "Waiting for time", 1);
    displayTextCentered(DISPLAY_HEIGHT / 2, btStatusText(), 1);
    return;
  }
  bool h24 = MOCHI_CLOCK_FORCE == 1 ? true : MOCHI_CLOCK_FORCE == 2 ? false : watch.is24Hour();
  String t = h24 ? watch.getTime("%H:%M") : watch.getTime("%I:%M");
  if (!h24 && t.length() > 0 && t.charAt(0) == '0') t.remove(0, 1);
  static int lastMinute = -1;
  int minute = watch.getMinute();
  if (minute != lastMinute) { lastMinute = minute; displayRequestClear(); }
  String date = watch.getTime("%a %d %b");
  String ampm = h24 ? String("") : watch.getTime("%p");
#if MOCHI_CLOCK_COMPACT
  displayText(0, 0, t.c_str(), 2);
  if (ampm.length()) displayText(DISPLAY_WIDTH - 14, 2, ampm.c_str(), 1);
#if MOCHI_CLOCK_DATE
  displayText(0, displayLineHeight(2) + 2, date.c_str(), 1);
#endif
#else
  const uint8_t lh = displayLineHeight(3);
  int16_t y = (DISPLAY_HEIGHT - lh) / 2;
#if MOCHI_CLOCK_DATE
  if (DISPLAY_HEIGHT >= 64) y -= 8;
#endif
  displayTextCentered(y, t.c_str(), 3);
  if (ampm.length()) displayText(DISPLAY_WIDTH - 14, 0, ampm.c_str(), 1);
#if MOCHI_CLOCK_DATE
  if (DISPLAY_HEIGHT >= 64) displayTextCentered(y + lh + 4, date.c_str(), 1);
#endif
#endif
}
`;
}


export function notificationsH(x: Ctx): string {
  const n = x.c.notifications;
  const anim = n.animationId && n.animationMs > 0;
  return `${headerBanner(x, 'notifications.h')}#pragma once
#include "config.h"
#include "display.h"
#include "mode_manager.h"
#include "animations.h"
#include "chronos.h"

#define MOCHI_NOTIF_MS ${n.durationMs}
#define MOCHI_NOTIF_APP ${n.showApp ? 1 : 0}
#define MOCHI_NOTIF_TITLE ${n.showTitle ? 1 : 0}
#define MOCHI_NOTIF_TEXT ${n.showText ? 1 : 0}
${anim ? `#define MOCHI_NOTIF_ANIM_MS ${n.animationMs}` : ''}

static String gNotifApp, gNotifTitle, gNotifText;

// Called every loop(): moves a pending notification out of the BLE callback buffers and requests NOTIFICATION mode.
static void notificationsUpdate() {
  if (!gNotifPending) return;
  gNotifApp = gNotifInApp; gNotifTitle = gNotifInTitle; gNotifText = gNotifInText;
  gNotifPending = false;
  if (modeRequest(MODE_NOTIFICATION, MOCHI_NOTIF_MS)) soundPlay(${sndRef(x, n.soundId)});
}

static void notifDraw() {
${anim ? '  if (modeElapsed() < MOCHI_NOTIF_ANIM_MS) { animDraw(); return; }' : ''}
  const uint8_t cpl = displayCharsPerLine();
  const uint8_t lh = displayLineHeight(1);
  char line[48];
  int16_t y = 0;
#if MOCHI_NOTIF_APP
  fitText(gNotifApp, line, cpl); displayText(0, y, line, 1); y += lh;
#endif
#if MOCHI_NOTIF_TITLE
  fitText(gNotifTitle, line, cpl); displayText(0, y, line, 1); y += lh;
#endif
#if MOCHI_NOTIF_TEXT
  uint16_t off = 0; const uint16_t len = gNotifText.length();
  while (y + lh <= DISPLAY_HEIGHT && off < len) {
    bool lastLine = (y + 2 * lh > DISPLAY_HEIGHT);
    String part = lastLine ? gNotifText.substring(off) : gNotifText.substring(off, off + cpl);
    fitText(part, line, cpl); displayText(0, y, line, 1); y += lh; off += cpl;
  }
#endif
}
`;
}

export function navigationH(x: Ctx): string {
  const n = x.c.navigation;
  const anim = n.animationId && n.animationMs > 0;
  return `${headerBanner(x, 'navigation.h')}#pragma once
#include "config.h"
#include "display.h"
#include "mode_manager.h"
#include "animations.h"
#include "chronos.h"

#define MOCHI_NAV_ICON ${x.H >= 48 ? 1 : 0}  // Chronos icons are 48x48 px; hidden on shorter displays
#define MOCHI_NAV_DURATION ${n.showDuration ? 1 : 0}
#define MOCHI_NAV_ETA ${n.showEta ? 1 : 0}
${anim ? `#define MOCHI_NAV_ANIM_MS ${n.animationMs}` : ''}

// Navigation data comes from the phone through Chronos; this firmware never talks to any maps service.
// Chronos provides strings plus a 48x48 1-bpp icon. There is no turn-direction value, so the manoeuvre arrow is the icon.
static void navUpdate() {
  Navigation& nav = watch.getNavigation();
  bool active = gChronosConnected && nav.active;
  if (gNavDirty) { gNavDirty = false; displayRequestClear(); }
  if (active) {
    if (modeCurrent() != MODE_NAVIGATION && gMode.ret != MODE_NAVIGATION) modeRequest(MODE_NAVIGATION, 0);
  } else {
    modeEnd(MODE_NAVIGATION);
  }
}

static void navDraw() {
${anim ? '  if (modeElapsed() < MOCHI_NAV_ANIM_MS) { animDraw(); return; }' : ''}
  Navigation& nav = watch.getNavigation();
  int16_t tx = 0;
#if MOCHI_NAV_ICON
  if (nav.hasIcon) { displayBitmap1bpp(0, (DISPLAY_HEIGHT - 48) / 2, 48, 48, nav.icon); tx = 54; }
#endif
  uint8_t cpl = (DISPLAY_WIDTH - tx) / 6; if (cpl > 47) cpl = 47;
  char line[48];
  int16_t y = 0;
  if (nav.distance.length() && y + displayLineHeight(2) <= DISPLAY_HEIGHT) {
    fitText(nav.distance, line, cpl / 2); displayText(tx, y, line, 2); y += displayLineHeight(2);
  }
  const uint8_t lh = displayLineHeight(1);
  if (nav.directions.length() && y + lh <= DISPLAY_HEIGHT) { fitText(nav.directions, line, cpl); displayText(tx, y, line, 1); y += lh; }
  if (nav.title.length() && y + lh <= DISPLAY_HEIGHT) { fitText(nav.title, line, cpl); displayText(tx, y, line, 1); y += lh; }
#if MOCHI_NAV_DURATION || MOCHI_NAV_ETA
  String extra;
#if MOCHI_NAV_DURATION
  extra += nav.duration;
#endif
#if MOCHI_NAV_ETA
  if (nav.eta.length()) { if (extra.length()) extra += "  "; extra += nav.eta; }
#endif
  if (extra.length() && y + lh <= DISPLAY_HEIGHT) { fitText(extra, line, cpl); displayText(tx, y, line, 1); }
#endif
}
`;
}

const ITEM_ENUM: Record<string, string> = { animSpeed: 'SI_ANIM_SPEED', introSpeed: 'SI_INTRO_SPEED', brightness: 'SI_BRIGHTNESS', invert: 'SI_INVERT', volume: 'SI_VOLUME', bluetooth: 'SI_BLUETOOTH', save: 'SI_SAVE', discard: 'SI_DISCARD', factoryReset: 'SI_RESET' };

export function settingsH(x: Ctx): string {
  const items = x.settingsItems.map((i) => ITEM_ENUM[i]!).join(', ');
  return `${headerBanner(x, 'settings.h')}#pragma once
#include "config.h"
#include "display.h"
#include "mode_manager.h"
#if MOCHI_AUDIO
#include "audio.h"
#endif
#if defined(MOCHI_ARCH_ESP32)
  #include <Preferences.h>
  static Preferences gPrefs;
#else
  #include <EEPROM.h>
#endif

// Menu: ${x.settingsItems.join(', ')}. Changes apply live but are only persisted by "Save".
// Leaving with the exit gesture (or the idle timeout) restores the last saved values.
enum { SI_ANIM_SPEED, SI_INTRO_SPEED, SI_BRIGHTNESS, SI_INVERT, SI_VOLUME, SI_BLUETOOTH, SI_SAVE, SI_DISCARD, SI_RESET };
static const uint8_t SETTINGS_ITEMS[] PROGMEM = { ${items} };
#define SETTINGS_ITEM_COUNT ${x.settingsItems.length}

static MochiSettings gSaved = kSettingsDefaults;
static int16_t gSel = 0;
static uint32_t gLastInput = 0, gToastUntil = 0, gResetArmedAt = 0;
static const char* gToast = "";
static bool gResetArmed = false;

static void settingsPersist(const MochiSettings& s) {
#if defined(MOCHI_ARCH_ESP32)
  gPrefs.begin("mochi", false); gPrefs.putBytes("settings", &s, sizeof(s)); gPrefs.end();
#else
  EEPROM.put(0, s);
#endif
}
static void settingsLoad() {
  MochiSettings t; bool ok = false;
#if defined(MOCHI_ARCH_ESP32)
  gPrefs.begin("mochi", false);
  if (gPrefs.getBytesLength("settings") == sizeof(t)) { gPrefs.getBytes("settings", &t, sizeof(t)); ok = true; }
  gPrefs.end();
#else
  EEPROM.get(0, t); ok = true;
#endif
  gSettings = (ok && t.magic == MOCHI_SETTINGS_MAGIC) ? t : kSettingsDefaults;  // wrong size/magic (e.g. new firmware layout) -> defaults
  gSaved = gSettings;
}
static void settingsApply() {
  displayApplySettings();
#if MOCHI_AUDIO
  audioApplyVolume();
#endif
}
static void settingsRestartIfBluetoothChanged(bool changed) {
#if defined(MOCHI_ARCH_ESP32) && MOCHI_BLUETOOTH
  if (changed) { delay(400); ESP.restart(); }
#else
  (void)changed;
#endif
}
static void settingsRevert() { gSettings = gSaved; settingsApply(); }
static void settingsSaveNow() {
  bool btChanged = gSettings.bluetooth != gSaved.bluetooth;
  settingsPersist(gSettings); gSaved = gSettings;
  gToast = "Saved"; gToastUntil = millis() + 1200;
  settingsRestartIfBluetoothChanged(btChanged);
}
static void settingsEnter() { gSel = 0; gLastInput = millis(); gResetArmed = false; gToastUntil = 0; }

static uint16_t stepNext(uint16_t cur, const uint16_t* steps, uint8_t n) {
  for (uint8_t i = 0; i < n; i++) if (steps[i] > cur) return steps[i];
  return steps[0];
}
static const uint16_t STEPS_SPEED[] = { 50, 75, 100, 150, 200 };
static const uint16_t STEPS_BRIGHT[] = { 16, 64, 128, 192, 255 };
static const uint16_t STEPS_VOL[] = { 0, 20, 40, 60, 80, 100 };

static void settingsRowText(uint8_t item, char* b, size_t n) {
  switch (item) {
    case SI_ANIM_SPEED: snprintf_P(b, n, PSTR("Anim speed: %u%%"), (unsigned)gSettings.animSpeedPct); break;
    case SI_INTRO_SPEED: snprintf_P(b, n, PSTR("Intro speed: %u%%"), (unsigned)gSettings.introSpeedPct); break;
    case SI_BRIGHTNESS: snprintf_P(b, n, PSTR("Brightness: %u"), (unsigned)gSettings.brightness); break;
    case SI_INVERT: snprintf_P(b, n, PSTR("Invert: %s"), gSettings.invert ? "ON" : "OFF"); break;
    case SI_VOLUME: snprintf_P(b, n, PSTR("Volume: %u"), (unsigned)gSettings.volume); break;
    case SI_BLUETOOTH: snprintf_P(b, n, PSTR("Bluetooth: %s"), gSettings.bluetooth ? "ON" : "OFF"); break;
    case SI_SAVE: snprintf_P(b, n, PSTR("Save changes")); break;
    case SI_DISCARD: snprintf_P(b, n, PSTR("Discard changes")); break;
    default: snprintf_P(b, n, gResetArmed ? PSTR("Reset: tap again!") : PSTR("Factory reset")); break;
  }
}

static void settingsChange(uint8_t item) {
  if (item != SI_RESET) gResetArmed = false;
  switch (item) {
    case SI_ANIM_SPEED: gSettings.animSpeedPct = stepNext(gSettings.animSpeedPct, STEPS_SPEED, 5); break;
    case SI_INTRO_SPEED: gSettings.introSpeedPct = stepNext(gSettings.introSpeedPct, STEPS_SPEED, 5); break;
    case SI_BRIGHTNESS: gSettings.brightness = (uint8_t)stepNext(gSettings.brightness, STEPS_BRIGHT, 5); settingsApply(); break;
    case SI_INVERT: gSettings.invert = !gSettings.invert; settingsApply(); break;
    case SI_VOLUME: gSettings.volume = (uint8_t)stepNext(gSettings.volume, STEPS_VOL, 6); settingsApply(); break;
    case SI_BLUETOOTH: gSettings.bluetooth = !gSettings.bluetooth; break;
    case SI_SAVE: settingsSaveNow(); break;
    case SI_DISCARD: settingsRevert(); gToast = "Discarded"; gToastUntil = millis() + 1200; break;
    default:
      if (!gResetArmed) { gResetArmed = true; gResetArmedAt = millis(); }
      else {
        bool btChanged = kSettingsDefaults.bluetooth != gSaved.bluetooth;
        gSettings = kSettingsDefaults; settingsPersist(gSettings); gSaved = gSettings; settingsApply();
        gResetArmed = false; gToast = "Reset done"; gToastUntil = millis() + 1200;
        settingsRestartIfBluetoothChanged(btChanged);
      }
      break;
  }
}

static void settingsHandleGesture(uint8_t g) {
  gLastInput = millis(); displayRequestClear();
  if (g == MOCHI_SET_NEXT) gSel = (gSel + 1) % SETTINGS_ITEM_COUNT;
  else if (g == MOCHI_SET_CHANGE) settingsChange(pgm_read_byte(&SETTINGS_ITEMS[gSel]));
  else if (g == MOCHI_SET_EXIT) { settingsRevert(); modeEnd(MODE_SETTINGS); }
}
static void settingsUpdate(uint32_t now) {
  if (modeCurrent() != MODE_SETTINGS) return;
  if (gResetArmed && now - gResetArmedAt > 3000) { gResetArmed = false; displayRequestClear(); }
  if (gToastUntil && (int32_t)(now - gToastUntil) >= 0) { gToastUntil = 0; displayRequestClear(); }
#if MOCHI_SET_IDLE_MS > 0
  if ((uint32_t)(now - gLastInput) >= MOCHI_SET_IDLE_MS) { settingsRevert(); modeEnd(MODE_SETTINGS); }
#endif
}
static void settingsDraw() {
  const int16_t lh = displayLineHeight(1);
  int16_t rows = DISPLAY_HEIGHT / lh;
  int16_t first = 0;
  if (SETTINGS_ITEM_COUNT > rows) {
    first = gSel - rows / 2;
    if (first < 0) first = 0;
    if (first > SETTINGS_ITEM_COUNT - rows) first = SETTINGS_ITEM_COUNT - rows;
  }
  char buf[32], line[40];
  for (int16_t r = 0; r < rows && first + r < SETTINGS_ITEM_COUNT; r++) {
    settingsRowText(pgm_read_byte(&SETTINGS_ITEMS[first + r]), buf, sizeof(buf));
    snprintf(line, sizeof(line), "%c%s", (first + r == gSel) ? '>' : ' ', buf);
    displayText(0, r * lh, line, 1);
  }
  if (gToastUntil) { displayFillRect(0, DISPLAY_HEIGHT - lh, DISPLAY_WIDTH, lh, false); displayText(0, DISPLAY_HEIGHT - lh, gToast, 1); }
}
`;
}

export function sketchIno(x: Ctx): string {
  const c = x.c;
  const L: string[] = [headerBanner(x, 'Mochi_Firmware.ino')];
  L.push('#include "config.h"', '#include "display.h"', '#include "mode_manager.h"');
  if (x.hasAudio) L.push('#include "audio.h"');
  L.push('#include "animations.h"');
  if (x.hasExpr) L.push('#include "expressions.h"');
  if (x.hasBle) L.push('#include "chronos.h"', '#include "bluetooth.h"');
  if (x.hasClock) L.push('#include "clock_mode.h"');
  if (x.hasNav) L.push('#include "navigation.h"');
  if (x.hasNotif) L.push('#include "notifications.h"');
  if (x.hasSettings) L.push('#include "settings.h"');
  if (x.hasTouch) L.push('#include "interactions.h"');
  const enter = (flag: boolean, cfg: { animationId?: string; animationMs: number }, mode: string) =>
    flag && cfg.animationId && cfg.animationMs > 0 ? `    case ${mode}: animStart(ANIM_${up(cfg.animationId)}); break;\n` : '';
  const settingsSound = x.hasSettings ? sndRef(x, c.settings.soundId) : -1;
  L.push(`
// Called by the mode manager whenever the active mode changes.
void onModeChanged(MochiMode mode) {
  displayRequestClear();
  switch (mode) {
    case MODE_IDLE: animStart(ANIM_${up(c.idleAnimationId)}); break;
${enter(x.hasClock, c.clock, 'MODE_CLOCK')}${enter(x.hasNav, c.navigation, 'MODE_NAVIGATION')}${enter(x.hasNotif, c.notifications, 'MODE_NOTIFICATION')}${x.hasSettings ? `    case MODE_SETTINGS: settingsEnter(); soundPlay(${settingsSound}); break;\n` : ''}    default: break;
  }
}

// One frame: the active mode decides what is drawn. Animated modes draw the current animation frame.
static void drawFrame() {
  switch (modeCurrent()) {
${x.hasClock ? '    case MODE_CLOCK: clockDraw(); break;\n' : ''}${x.hasNav ? '    case MODE_NAVIGATION: navDraw(); break;\n' : ''}${x.hasNotif ? '    case MODE_NOTIFICATION: notifDraw(); break;\n' : ''}${x.hasSettings ? '    case MODE_SETTINGS: settingsDraw(); break;\n' : ''}    default: animDraw(); break;
  }
}

static uint32_t gLastFrame = 0;

void setup() {
  Serial.begin(115200);
${x.hasSettings ? '  settingsLoad();' : ''}
  displayBegin();
${x.hasAudio ? '  audioBegin();' : ''}
${x.hasBle ? '  btBegin();' : ''}
${x.hasTouch ? '  interactionsBegin();' : ''}
${x.hasAudio && c.audio.startupSoundId ? `  soundPlay(${sndRef(x, c.audio.startupSoundId)});` : ''}
${c.introAnimationId ? `  uint32_t introMs = (uint32_t)MOCHI_INTRO_MS * 100UL / (gSettings.introSpeedPct < 10 ? 10 : gSettings.introSpeedPct);
  if (modeRequest(MODE_INTRO, introMs)) animStart(ANIM_${up(c.introAnimationId)});
  else animStart(ANIM_${up(c.idleAnimationId)});` : `  animStart(ANIM_${up(c.idleAnimationId)});`}
}

void loop() {
  uint32_t now = millis();
${x.hasBle ? '  btLoop();' : ''}
${x.hasNotif ? '  notificationsUpdate();' : ''}
${x.hasNav ? '  navUpdate();' : ''}
${x.hasTouch ? `  uint8_t g = touchPoll(now);
  if (g != GESTURE_NONE) {
${x.hasSettings ? '    if (modeCurrent() == MODE_SETTINGS) settingsHandleGesture(g);\n    else interactionsDispatch(g, now);' : '    interactionsDispatch(g, now);'}
  }` : ''}
${x.hasSettings ? '  settingsUpdate(now);' : ''}
  modeUpdate(now);
  animUpdate(now);
${x.hasAudio ? '  soundUpdate(now);' : ''}
  if ((uint32_t)(now - gLastFrame) >= MOCHI_FRAME_MS) { gLastFrame = now; displayRender(drawFrame); }
}
`);
  return L.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^[ \t]+\n/gm, '') ;
}

export function librariesTxt(x: Ctx): string {
  const { d, b } = x;
  const libs: string[] = [];
  if (x.mono) libs.push('U8g2  (by oliver, olikraus)  -  display driver');
  else {
    libs.push('Adafruit GFX Library');
    libs.push(d.library === 'adafruit-ili9341' ? 'Adafruit ILI9341' : 'Adafruit ST7735 and ST7789 Library');
    libs.push('Adafruit BusIO  (dependency of the Adafruit libraries)');
  }
  if (x.hasAudio && x.c.audio.driver === 'dfplayer') libs.push('DFRobotDFPlayerMini');
  if (x.hasBle) libs.push('ChronosESP32  (fbiego, API reference verified against v1.9.1)', 'NimBLE-Arduino  (h2zero, dependency of ChronosESP32)', 'ESP32Time  (fbiego, dependency of ChronosESP32)');
  const bundled = ['Wire / SPI', x.hasSettings ? (x.avr ? 'EEPROM' : 'Preferences') : '', x.avr && x.hasAudio && x.c.audio.driver === 'dfplayer' ? 'SoftwareSerial' : ''].filter(Boolean);
  const boardCore = b.arch === 'esp32' ? 'esp32:esp32  (Arduino-ESP32 core' + (x.c.audio.driver === 'passive' ? ', version 3.0 or newer for tone()' : '') + ')' : 'arduino:avr';
  return `# Libraries required by this firmware (install with Library Manager or: arduino-cli lib install "<name>")
# Library versions are not pinned by the generator. Use the latest releases and report incompatibilities.

${libs.join('\n')}

# Bundled with the board core (nothing to install)
${bundled.join('\n')}

# Board core
${boardCore}
# FQBN: ${b.fqbn}
`;
}

export function readmeMd(x: Ctx, issues: Issue[], mem: MemoryEstimate): string {
  const { c, b, d } = x;
  const pinRows = Object.entries(c.pins).filter(([, v]) => v !== undefined).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
  const gest = c.touch.type === 'none' ? '_No touch input configured._' : c.interactions.map((r) => `| ${r.gesture} | ${r.action.kind === 'expression' ? 'expression ' + r.action.expressionId : 'toggle mode ' + r.action.mode} | ${r.action.cooldownMs} ms |`).join('\n');
  const kb = (n: number) => (n / 1024).toFixed(1) + ' KB';
  const memRows = mem.items.map((i) => `| ${i.label} | ${kb(i.flashBytes)} | ${kb(i.ramBytes)} | ${i.confidence} |`).join('\n');
  const iss = issues.filter((i) => i.severity !== 'info');
  const info = issues.filter((i) => i.severity === 'info');
  const fmt = (i: Issue) => `- **${i.severity.toUpperCase()}** \`${i.code}\`: ${i.message}`;
  return `# ${c.name} - Mochi firmware

Generated by Mochi Core Engine ${ENGINE_VERSION} (project schema v${c.schemaVersion}) for **${b.name}** with **${d.name}**.

> **Status: generated source, NOT compiled and NOT hardware-tested by the generator.**
> Compile it yourself (below). If compilation fails, the library versions or board core are the first things to check.

## Build

\`\`\`
arduino-cli core update-index
arduino-cli core install ${b.arch === 'esp32' ? 'esp32:esp32' : 'arduino:avr'}
# install the libraries listed in libraries.txt, e.g.
arduino-cli lib install "U8g2"
arduino-cli compile --fqbn ${b.fqbn} .
arduino-cli upload  --fqbn ${b.fqbn} -p <PORT> .
\`\`\`

Open this folder as a sketch (the folder name must be \`Mochi_Firmware\`). Frame data lives in \`src/assets/\` because
Arduino tooling only guarantees \`src/\` subfolders are part of the build.

## Pins
| Function | Pin |
| --- | --- |
${pinRows}

## Gestures
| Gesture | Action | Cooldown |
| --- | --- | --- |
${gest}

Taps are counted within ${c.touch.multiTapWindowMs} ms of each other; a hold of ${c.touch.longPressMs} ms is a long press and cancels pending taps.
With a highest configured tap of ${x.maxTap}, lower tap counts fire after the ${c.touch.multiTapWindowMs} ms window, so single taps feel slightly delayed.

## Modes
IDLE, INTRO, EXPRESSION${x.hasClock ? ', CLOCK' : ''}${x.hasNav ? ', NAVIGATION' : ''}${x.hasNotif ? ', NOTIFICATION' : ''}${x.hasSettings ? ', SETTINGS' : ''}. A request is only accepted when its priority is at least that of the active mode.
Priorities: ${Object.entries(c.modes.priorities).map(([k, v]) => `${k}=${v}`).join(', ')}.
${x.hasBle ? `
## Chronos (Bluetooth)
Pair from the **Chronos app** (Watches tab > Pair New Devices), not from the phone's Bluetooth settings. Device name: \`${c.bluetooth.deviceName}\`.
Time, notifications and navigation arrive through ChronosESP32 v1.9.x; the app's notification permissions are configured on the phone.
Navigation shows distance/instruction text and Chronos' 48x48 manoeuvre icon (the library exposes no separate turn-direction value).
Bluetooth on/off is applied at boot; changing it in the menu saves and restarts the board.
` : ''}
## Memory estimate (${mem.status.toUpperCase()})
Flash ${kb(mem.flashBytes)} of ${kb(mem.flashBudget)} (${mem.flashPercent.toFixed(0)}%), static RAM ${kb(mem.ramBytes)} of ${kb(mem.ramBudget)} (${mem.ramPercent.toFixed(0)}%).

| Item | Flash | RAM | Basis |
| --- | --- | --- | --- |
${memRows}

${mem.note}

## Generator warnings
${iss.length ? iss.map(fmt).join('\n') : '_None._'}

## Notes
${info.length ? info.map(fmt).join('\n') : '_None._'}
`;
}
