# Generated firmware architecture

Layers (each file only depends on those above it):

| Layer | Files | Responsibility |
| --- | --- | --- |
| Configuration | `config.h` | pins, features, timing, enums, persisted settings struct (all derived from the project) |
| **Hardware drivers** | `display.h`, `audio.h`, touch driver in `interactions.h`, `chronos.h`/`bluetooth.h` | talk to U8g2 / Adafruit / DFPlayer / buzzer / ChronosESP32; everything else calls `display*()`, `soundPlay()` |
| **Animation handling** | `animations.h`, `expressions.h`, `src/assets/anim_*.h` | frame tables in PROGMEM, speed-scaled playback, wipe transition; expression = animation + sound + duration |
| **Interaction handling** | `interactions.h` | debounce, multi-tap / long-press detection, cooldowns, gesture -> action rules |
| **System modes** | `mode_manager.h`, `settings.h`, `clock_mode.h`, `navigation.h`, `notifications.h` | priority-based mode state machine and the mode screens |
| Sketch | `Mochi_Firmware.ino` | wiring: setup, loop, per-mode drawing dispatch, `onModeChanged` |

Only modules the project needs are generated. Frame data is in `src/assets/` (Arduino tooling guarantees `src/` is built).

## Behaviour rules
* **Mode priority:** a request is accepted only if `priority >= current`. Timed modes end by themselves; persistent modes end via `modeEnd`.
  On finishing, a mode returns to the previous *persistent* mode (or IDLE, per `modes.returnTo`). A persistent mode that ended while hidden is not returned to.
* **Gestures:** debounce (`touch.debounceMs`); taps counted within `multiTapWindowMs`; the highest configured tap count fires immediately, lower counts fire after the window.
  A long press fires once while held and discards pending taps. Each gesture has one action (duplicates rejected at validation). Cooldown is per rule.
* **Settings menu:** edits apply live; only *Save* persists; the exit gesture or idle timeout reverts. Factory reset needs two activations within 3 s.
* **Frame formats:** mono = SSD1306/SH1106/SSD1309 page layout (= U8g2 buffer layout, copied directly); colour = native-endian RGB565 via `drawRGBBitmap`.
  AVR uses U8g2 page-buffer mode (128 bytes RAM) and EEPROM; ESP32 uses a full buffer and Preferences.

## Known limits
Colour TFT text screens redraw without a full clear except on content changes; notification text is truncated/wrapped, not scrolled;
non-ASCII notification text is shown as `?`; a notification arriving while another is pending is dropped; SPI OLEDs are not generated.
