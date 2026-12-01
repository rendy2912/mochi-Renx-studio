#pragma once
#include "Arduino.h"
typedef const void* u8g2_cb_t_ptr;
#define U8G2_R0 ((const void*)0)
#define U8X8_PIN_NONE 255
struct U8g2Stub {
  U8g2Stub(const void*, uint8_t = 255, uint8_t = 255, uint8_t = 255) {}
  bool begin() { return true; }
  void setBusClock(uint32_t) {}
  void setFlipMode(uint8_t) {}
  void setContrast(uint8_t) {}
  bool sendF(const char*, ...) { return true; }
  void clearBuffer() {}
  void sendBuffer() {}
  void firstPage() {}
  uint8_t nextPage() { return 0; }
  uint8_t* getBufferPtr() { static uint8_t b[8192]; return b; }
  uint8_t getBufferCurrTileRow() { return 0; }
  void setFont(const uint8_t*) {}
  void setFontPosTop() {}
  int drawStr(int, int, const char*) { return 0; }
  int getStrWidth(const char*) { return 0; }
  void setDrawColor(uint8_t) {}
  void drawBox(int, int, int, int) {}
  void drawPixel(int, int) {}
};
static const uint8_t u8g2_font_6x12_tf[1] = {0}, u8g2_font_logisoso16_tr[1] = {0}, u8g2_font_logisoso24_tr[1] = {0}, u8g2_font_logisoso32_tr[1] = {0};
#define MK(stem) typedef U8g2Stub stem##_F_HW_I2C; typedef U8g2Stub stem##_1_HW_I2C;
MK(U8G2_SSD1306_128X64_NONAME) MK(U8G2_SSD1306_128X32_UNIVISION) MK(U8G2_SH1106_128X64_NONAME) MK(U8G2_SSD1309_128X64_NONAME2)
