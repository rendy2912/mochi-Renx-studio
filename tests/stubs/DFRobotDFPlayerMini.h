#pragma once
#include "Arduino.h"
struct DFRobotDFPlayerMini {
  bool begin(Print_&, bool = true, bool = true) { return true; }
  void volume(uint8_t) {}
  void play(int) {}
};
