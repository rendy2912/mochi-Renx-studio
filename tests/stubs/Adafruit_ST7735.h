#pragma once
#include "Adafruit_GFX.h"
#define INITR_BLACKTAB 1
struct Adafruit_ST7735 : Adafruit_GFX_Stub { Adafruit_ST7735(SPIClass*, int8_t, int8_t, int8_t) {} void initR(uint8_t) {} };
