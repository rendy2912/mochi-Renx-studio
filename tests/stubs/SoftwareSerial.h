#pragma once
#include "Arduino.h"
struct SoftwareSerial : Print_ { SoftwareSerial(int, int) {} };
