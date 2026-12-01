#pragma once
#include "Arduino.h"
struct EEPROMClass { template <typename T> T& get(int, T& t) { return t; } template <typename T> const T& put(int, const T& t) { return t; } };
static EEPROMClass EEPROM;
