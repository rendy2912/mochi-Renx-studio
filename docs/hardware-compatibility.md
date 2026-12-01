# Hardware compatibility

Everything below is enforced by `validatePins` / `validateProject`; unsupported combinations are errors and no firmware is emitted.

| Board | Chronos / BLE | Capacitive touch | Settings storage | Notes |
| --- | --- | --- | --- | --- |
| ESP32 DevKit V1 | yes | GPIO 0,2,4,12,13,14,15,27,32,33 | Preferences (NVS) | GPIO6-11 flash (error); 34-39 input-only; 0,2,5,12,15 strapping; 1,3 UART0 |
| ESP32-C3 | yes | **no** (use TTP223) | Preferences | GPIO12-17 flash (error); 2,8,9 strapping; 18,19 USB; 20,21 UART0 |
| ESP32-S2 | **no BLE radio -> Chronos unsupported** | GPIO 1-14 | Preferences | 22-25 do not exist; 26-32 flash; 33-37 PSRAM warning; 46 input-only |
| ESP32-S3 | yes | GPIO 1-14 | Preferences | 22-25 do not exist; 26-32 flash; 33-37 PSRAM warning; 0,3,45,46 strapping |
| Arduino Uno / Nano | **no -> Chronos unsupported** | no | EEPROM | I2C = A4/A5 and SPI = 11/12/13 are fixed; Nano A6/A7 input-only; 2 KB RAM |
| Arduino Mega 2560 | **no -> Chronos unsupported** | no | EEPROM | I2C 20/21, SPI 50-53 fixed; SoftwareSerial RX limited to certain pins |

Displays: monochrome OLEDs use U8g2 over hardware I2C only. Colour TFTs (ST7735, ST7789, ILI9341) use Adafruit GFX over hardware SPI.
SPI OLEDs are not supported yet. Colour TFT backlight is not controlled (Brightness has no effect; invert works).
Capacitive touch polarity differs: ESP32 (original) reads lower when touched; S2/S3 read higher. The generator picks the right comparison; `touch.threshold` still needs calibrating on your pad.

Not supported yet (reported, never silently ignored): separate microSD modules, external flash storage, playing uploaded audio files from the MCU
(DFPlayer plays files you copy to its SD card; buzzers play note sequences).

Audio: passive buzzer uses `tone()` (ESP32 needs arduino-esp32 core 3.x). Buzzers have no volume control, so the Volume setting is mute/on.
