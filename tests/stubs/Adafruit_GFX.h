#pragma once
#include "Arduino.h"
#include "SPI.h"
struct Adafruit_GFX_Stub {
  void setRotation(uint8_t) {}
  void setTextWrap(bool) {}
  void fillScreen(uint16_t) {}
  void invertDisplay(bool) {}
  void drawRGBBitmap(int, int, const uint16_t*, int, int) {}
  void setTextSize(uint8_t) {}
  void setTextColor(uint16_t, uint16_t) {}
  void setCursor(int, int) {}
  void print(const char*) {}
  void fillRect(int, int, int, int, uint16_t) {}
  void drawPixel(int, int, uint16_t) {}
};
