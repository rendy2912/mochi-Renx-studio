# Project schema

A project is one JSON document. `schemaVersion` (integer, currently **1**) is mandatory.

## Versioning rules
* The engine refuses documents with a **newer** `schemaVersion` than it knows (`SCHEMA_TOO_NEW`) and never modifies them.
* Older documents are upgraded by `MIGRATIONS[n]` (version n -> n+1), applied in order on a deep copy (`migrateProject`).
  There is only one schema version so far, so the registry is empty; a missing step is reported as `SCHEMA_NO_MIGRATION`.
* Optional sections (`touch`, `audio`, `features`, `bluetooth`, `modes`, `clock`, `navigation`, `notifications`, `settings`, `defaults`, `display.rotation`)
  are deep-merged with defaults, so older projects keep working when new optional fields are added.
* **When you change the shape:** bump `CURRENT_SCHEMA_VERSION`, add `MIGRATIONS[oldVersion]`, add a test with a stored old document.

## Required fields
`name`, `board`, `display.id`, `pins`, `animations` (>= 1), `idleAnimationId`.

## Important fields
| Field | Notes |
| --- | --- |
| `board` | `esp32-devkit-v1`, `esp32-c3`, `esp32-s2`, `esp32-s3`, `arduino-uno`, `arduino-mega`, `arduino-nano` |
| `display.id` | `ssd1306-128x64`, `ssd1306-128x32`, `sh1106-128x64`, `ssd1309-128x64`, `st7735`, `st7789`, `ili9341`; colour panels accept `width`/`height` |
| `pins` | GPIO numbers (ESP32) or Arduino pin numbers (AVR; A0 = 14 on Uno/Nano, 54 on Mega) |
| `animations[].source` | `{kind:"builtin", preset}` or `{kind:"frames"}` (frames are supplied to `generateFirmware`) |
| `expressions[]` | animation + optional sound + duration. Looping animations need `durationMs` |
| `interactions[]` | `{gesture, action:{kind:"expression"|"mode", ..., cooldownMs, transition, priority?}}`; one action per gesture |
| `modes.priorities` / `modes.returnTo` | per-mode priority and `previous`/`idle` return behaviour |
| `sounds[]` | `notes:[{freq,ms}]` for buzzers (freq 0 = rest), `track` for DFPlayer |

Ids (`animations`, `expressions`, `sounds`) match `^[a-z][a-z0-9_]{0,23}$` because they become C identifiers.
