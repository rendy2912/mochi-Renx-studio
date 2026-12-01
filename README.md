# Mochi Core Engine

Phase 1 + 2 of **Mochi Custom Studio**: a framework-free TypeScript engine that turns a versioned project
description into Arduino firmware for a Dasai Mochi-inspired OLED robot. It has no UI and no runtime dependencies,
and is designed to be imported by the React frontend in Phase 3.

| Area | What it does |
| --- | --- |
| `src/schema.ts` | Versioned project schema (`schemaVersion`), defaults, migration registry, structural parsing with path-addressed errors |
| `src/hardware.ts` | Board profiles (ESP32 DevKit V1, C3, S2, S3, Uno, Mega, Nano) and display profiles (SSD1306 x2, SH1106, SSD1309, ST7735, ST7789, ILI9341) |
| `src/validate.ts` | Board-specific pin validation (reserved, input-only, strapping, USB/UART, fixed AVR pins, touch channels, SoftwareSerial RX) and project validation (references, gesture conflicts, feature support) |
| `src/image.ts` | Real conversion: RGBA -> resize (area filter, contain/cover/stretch) -> threshold / Floyd-Steinberg / Bayer -> SSD1306/SH1106/SSD1309 page layout, or RGB565 |
| `src/builtin.ts` | Procedural eye animations (idle, intro, happy, sad, angry, sleep, surprise) so projects work without any artwork |
| `src/memory.ts` | Flash/RAM estimate. Frame data and buffers are exact; library/core sizes are heuristics and labelled as such |
| `src/firmware/` | The firmware generator and its C++ templates |
| `src/cli.ts` | `mochi-generate project.json out/` |

## Use

```
npm install
npm test                       # builds and runs every test, offline
npm run generate:c3            # -> out/esp32-c3/Mochi_Firmware/
npm run generate:devkit        # -> out/esp32-devkit/Mochi_Firmware/
```

```ts
import { parseProject, generateFirmware } from 'mochi-core-engine';

const parsed = parseProject(jsonText);                 // migrates, fills defaults, validates structure
if (!parsed.ok) return showIssues(parsed.issues);
const result = generateFirmware(parsed.config!, { myAnim: rgbaFrames });  // custom frames supplied by the caller
// result.ok === false  -> result.issues explains why; no files are emitted
// result.files         -> { 'Mochi_Firmware.ino': '...', 'config.h': '...', 'src/assets/anim_idle.h': '...' }
// result.memory        -> flash/RAM estimate with per-item confidence
```

Custom animations are passed as decoded RGBA frames (`{ width, height, data }`). Decoding GIF/PNG/MP4 is the
frontend's job (Canvas / `VideoDecoder`); the engine deliberately stays platform-independent.

## Verification status (read this)

What was actually run, offline, in the build environment:

* TypeScript strict build, **65 tests, all passing** (`npm test`).
* Image conversion, pin validation, schema parsing/migration and firmware generation are unit tested.
* **Generated C++ is syntax-checked with g++** for 8 board/display/audio combinations, including all three examples.
  This uses small hand-written stub headers (`tests/stubs/`) that mirror the Arduino and library APIs *as documented*.
  It proves the generated code is internally consistent. It does **not** prove it compiles against the real libraries.
* **The generated gesture detector and mode manager are compiled and executed on the host** with a simulated clock
  (`tests/harness/gesture_mode.cpp`): single/double/triple/quad tap, long press, tap-then-long, contact bounce,
  mode priority, return-to-previous.

What was **not** done:

* **Arduino CLI was not available**, so no generated sketch has been compiled with a real toolchain or real libraries.
  Install Arduino CLI and run `arduino-cli compile` (see each generated README) before trusting a build.
* **Nothing was tested on hardware.** Display output, touch behaviour, buzzer/DFPlayer audio and BLE are unverified.
* Library versions are not pinned. U8g2, Adafruit, DFRobotDFPlayerMini, NimBLE-Arduino and ChronosESP32 may differ
  from the APIs assumed here; the stubs encode what the public documentation says.
* Flash/RAM numbers for libraries and core are rough heuristics. Trust the compiler's report.

See [docs/firmware-architecture.md](docs/firmware-architecture.md), [docs/hardware-compatibility.md](docs/hardware-compatibility.md),
[docs/schema.md](docs/schema.md) and [docs/chronos.md](docs/chronos.md).

## Examples

| File | Hardware |
| --- | --- |
| `examples/esp32-c3-ssd1306.json` | ESP32-C3, SSD1306 128x64, TTP223, passive buzzer, Chronos (clock, notifications, navigation) |
| `examples/esp32-devkit-sh1106.json` | ESP32 DevKit V1, SH1106 128x64, capacitive touch on GPIO4, DFPlayer Mini, Chronos |
| `examples/arduino-uno-ssd1306-128x32.json` | Arduino Uno, SSD1306 128x32, TTP223, passive buzzer, no Bluetooth (estimated ~91% of flash: close to the limit) |

## Installing Arduino CLI (for compiling generated firmware)

Install from <https://arduino.github.io/arduino-cli/>, then `arduino-cli core install esp32:esp32` (or `arduino:avr`) and install
the libraries from the generated `libraries.txt`. Phase 4 will wrap this in the Device Flasher backend.

## License

MIT
