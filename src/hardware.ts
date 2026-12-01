import type { BoardId, DisplayId } from './types.js';

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const set = (...parts: (number | number[])[]): Set<number> => new Set(parts.flat());

export interface BoardProfile {
  id: BoardId; name: string; arch: 'esp32' | 'avr'; fqbn: string;
  /** Application flash budget in bytes (default partition scheme on ESP32, usable flash on AVR). */
  flashBytes: number;
  /** Static RAM budget in bytes as reported by the Arduino build ("Global variables use X of Y"). */
  ramBytes: number;
  hasBle: boolean;
  validPins: Set<number>;
  flashReserved: Set<number>;
  psram: Set<number>;
  inputOnly: Set<number>;
  strapping: Map<number, string>;
  usb: Set<number>;
  uart0: Set<number>;
  /** Fixed hardware pins (AVR). ESP32 routes peripherals through the GPIO matrix, so these are only defaults. */
  i2c: { sda: number; scl: number; fixed: boolean };
  spi: { mosi: number; miso: number; sck: number; cs: number; fixed: boolean };
  /** Pins that support touchRead(); null = no capacitive touch peripheral. */
  touchPins: Set<number> | null;
  /** Touch peripheral flavour: raw value drops (v1) or rises (v2) when touched. */
  touchGen: 1 | 2 | null;
  /** SoftwareSerial RX-capable pins on AVR boards that restrict them (Mega). null = any pin. */
  softSerialRx: Set<number> | null;
  /** AVR: pins where tone() collides with PWM (Timer2). */
  toneTimerPins: Set<number>;
}

const esp32Strap = (m: [number, string][]) => new Map(m);

const BOARDS: Record<BoardId, BoardProfile> = {
  'esp32-devkit-v1': {
    id: 'esp32-devkit-v1', name: 'ESP32 DevKit V1', arch: 'esp32', fqbn: 'esp32:esp32:esp32',
    flashBytes: 1310720, ramBytes: 327680, hasBle: true,
    validPins: set(range(0, 19), 21, 22, 23, range(25, 27), range(32, 39)),
    flashReserved: set(range(6, 11)), psram: set(),
    inputOnly: set(34, 35, 36, 37, 38, 39),
    strapping: esp32Strap([
      [0, 'must be HIGH at boot (LOW enters the serial bootloader)'],
      [2, 'must be LOW/floating at boot to enter download mode and drives the on-board LED'],
      [5, 'sets SDIO timing at boot (must be HIGH)'],
      [12, 'MTDI: must be LOW at boot (selects flash voltage); HIGH can prevent boot'],
      [15, 'MTDO: HIGH at boot enables boot logging on UART0'],
    ]),
    usb: set(), uart0: set(1, 3),
    i2c: { sda: 21, scl: 22, fixed: false }, spi: { mosi: 23, miso: 19, sck: 18, cs: 5, fixed: false },
    touchPins: set(0, 2, 4, 12, 13, 14, 15, 27, 32, 33), touchGen: 1, softSerialRx: null, toneTimerPins: set(),
  },
  'esp32-c3': {
    id: 'esp32-c3', name: 'ESP32-C3', arch: 'esp32', fqbn: 'esp32:esp32:esp32c3',
    flashBytes: 1310720, ramBytes: 327680, hasBle: true,
    validPins: set(range(0, 21)), flashReserved: set(range(12, 17)), psram: set(), inputOnly: set(),
    strapping: esp32Strap([
      [2, 'strapping pin (boot mode); keep it HIGH/floating at boot'],
      [8, 'strapping pin (ROM log / download mode); keep it HIGH at boot'],
      [9, 'strapping pin tied to the BOOT button; LOW at boot enters download mode'],
    ]),
    usb: set(18, 19), uart0: set(20, 21),
    i2c: { sda: 8, scl: 9, fixed: false }, spi: { mosi: 7, miso: 2, sck: 6, cs: 10, fixed: false },
    touchPins: null, touchGen: null, softSerialRx: null, toneTimerPins: set(),
  },
  'esp32-s2': {
    id: 'esp32-s2', name: 'ESP32-S2', arch: 'esp32', fqbn: 'esp32:esp32:esp32s2',
    flashBytes: 1310720, ramBytes: 327680, hasBle: false,
    validPins: set(range(0, 21), range(26, 46)), flashReserved: set(range(26, 32)), psram: set(range(33, 37)),
    inputOnly: set(46),
    strapping: esp32Strap([
      [0, 'strapping pin (boot mode); must be HIGH at boot'],
      [45, 'strapping pin (VDD_SPI voltage); must be LOW at boot'],
      [46, 'strapping pin (boot/ROM log); also input-only'],
    ]),
    usb: set(19, 20), uart0: set(43, 44),
    i2c: { sda: 8, scl: 9, fixed: false }, spi: { mosi: 35, miso: 37, sck: 36, cs: 34, fixed: false },
    touchPins: set(range(1, 14)), touchGen: 2, softSerialRx: null, toneTimerPins: set(),
  },
  'esp32-s3': {
    id: 'esp32-s3', name: 'ESP32-S3', arch: 'esp32', fqbn: 'esp32:esp32:esp32s3',
    flashBytes: 1310720, ramBytes: 327680, hasBle: true,
    validPins: set(range(0, 21), range(26, 48)), flashReserved: set(range(26, 32)), psram: set(range(33, 37)),
    inputOnly: set(),
    strapping: esp32Strap([
      [0, 'strapping pin (boot mode); must be HIGH at boot'],
      [3, 'strapping pin (JTAG signal source)'],
      [45, 'strapping pin (VDD_SPI voltage); must be LOW at boot'],
      [46, 'strapping pin (boot/ROM log); must be LOW at boot'],
    ]),
    usb: set(19, 20), uart0: set(43, 44),
    i2c: { sda: 8, scl: 9, fixed: false }, spi: { mosi: 11, miso: 13, sck: 12, cs: 10, fixed: false },
    touchPins: set(range(1, 14)), touchGen: 2, softSerialRx: null, toneTimerPins: set(),
  },
  'arduino-uno': {
    id: 'arduino-uno', name: 'Arduino Uno R3', arch: 'avr', fqbn: 'arduino:avr:uno',
    flashBytes: 32256, ramBytes: 2048, hasBle: false,
    validPins: set(range(0, 19)), flashReserved: set(), psram: set(), inputOnly: set(), strapping: new Map(),
    usb: set(), uart0: set(0, 1),
    i2c: { sda: 18, scl: 19, fixed: true }, spi: { mosi: 11, miso: 12, sck: 13, cs: 10, fixed: true },
    touchPins: null, touchGen: null, softSerialRx: null, toneTimerPins: set(3, 11),
  },
  'arduino-nano': {
    id: 'arduino-nano', name: 'Arduino Nano', arch: 'avr', fqbn: 'arduino:avr:nano:cpu=atmega328',
    flashBytes: 30720, ramBytes: 2048, hasBle: false,
    validPins: set(range(0, 21)), flashReserved: set(), psram: set(), inputOnly: set(20, 21), strapping: new Map(),
    usb: set(), uart0: set(0, 1),
    i2c: { sda: 18, scl: 19, fixed: true }, spi: { mosi: 11, miso: 12, sck: 13, cs: 10, fixed: true },
    touchPins: null, touchGen: null, softSerialRx: null, toneTimerPins: set(3, 11),
  },
  'arduino-mega': {
    id: 'arduino-mega', name: 'Arduino Mega 2560', arch: 'avr', fqbn: 'arduino:avr:mega:cpu=atmega2560',
    flashBytes: 253952, ramBytes: 8192, hasBle: false,
    validPins: set(range(0, 69)), flashReserved: set(), psram: set(), inputOnly: set(), strapping: new Map(),
    usb: set(), uart0: set(0, 1),
    i2c: { sda: 20, scl: 21, fixed: true }, spi: { mosi: 51, miso: 50, sck: 52, cs: 53, fixed: true },
    touchPins: null, touchGen: null, softSerialRx: set(10, 11, 12, 13, 14, 15, 50, 51, 52, 53, range(62, 69)),
    toneTimerPins: set(9, 10),
  },
};

export function getBoard(id: string): BoardProfile | undefined {
  return (BOARDS as Record<string, BoardProfile>)[id];
}
export const BOARD_IDS = Object.keys(BOARDS) as BoardId[];

export interface DisplayProfile {
  id: DisplayId; name: string; kind: 'mono' | 'color'; controller: string;
  width: number; height: number;
  /** Library used by the generated firmware. */
  library: 'u8g2' | 'adafruit-st7735' | 'adafruit-st7789' | 'adafruit-ili9341';
  bus: 'i2c' | 'spi';
  /** U8g2 class stem, e.g. U8G2_SSD1306_128X64_NONAME (mono only). */
  u8g2Stem?: string;
  /** Whether width/height may be overridden (colour panels come in several sizes). */
  resizable: boolean;
}

const DISPLAYS: Record<DisplayId, DisplayProfile> = {
  'ssd1306-128x64': { id: 'ssd1306-128x64', name: 'SSD1306 128x64', kind: 'mono', controller: 'SSD1306', width: 128, height: 64, library: 'u8g2', bus: 'i2c', u8g2Stem: 'U8G2_SSD1306_128X64_NONAME', resizable: false },
  'ssd1306-128x32': { id: 'ssd1306-128x32', name: 'SSD1306 128x32', kind: 'mono', controller: 'SSD1306', width: 128, height: 32, library: 'u8g2', bus: 'i2c', u8g2Stem: 'U8G2_SSD1306_128X32_UNIVISION', resizable: false },
  'sh1106-128x64': { id: 'sh1106-128x64', name: 'SH1106 128x64', kind: 'mono', controller: 'SH1106', width: 128, height: 64, library: 'u8g2', bus: 'i2c', u8g2Stem: 'U8G2_SH1106_128X64_NONAME', resizable: false },
  'ssd1309-128x64': { id: 'ssd1309-128x64', name: 'SSD1309 128x64', kind: 'mono', controller: 'SSD1309', width: 128, height: 64, library: 'u8g2', bus: 'i2c', u8g2Stem: 'U8G2_SSD1309_128X64_NONAME2', resizable: false },
  st7735: { id: 'st7735', name: 'ST7735', kind: 'color', controller: 'ST7735', width: 128, height: 160, library: 'adafruit-st7735', bus: 'spi', resizable: true },
  st7789: { id: 'st7789', name: 'ST7789', kind: 'color', controller: 'ST7789', width: 240, height: 240, library: 'adafruit-st7789', bus: 'spi', resizable: true },
  ili9341: { id: 'ili9341', name: 'ILI9341', kind: 'color', controller: 'ILI9341', width: 240, height: 320, library: 'adafruit-ili9341', bus: 'spi', resizable: true },
};

export function getDisplay(id: string): DisplayProfile | undefined {
  return (DISPLAYS as Record<string, DisplayProfile>)[id];
}
export const DISPLAY_IDS = Object.keys(DISPLAYS) as DisplayId[];
