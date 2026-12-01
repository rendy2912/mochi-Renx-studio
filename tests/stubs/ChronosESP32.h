#pragma once
// Subset of the ChronosESP32 v1.9.1 public API exactly as documented in the library's api.md.
#include "Arduino.h"
#define CS_ICON_DATA_SIZE 288
struct Notification { int icon; String app; String time; String title; String message; };
struct Navigation { bool active; bool isNavigation; bool hasIcon; String distance; String duration; String eta; String title; String directions; String speed; uint8_t icon[CS_ICON_DATA_SIZE]; uint32_t iconCRC; };
enum Config { CF_TIME, CF_HR24, CF_NAV_DATA, CF_NAV_ICON, CF_SYNCED, CF_MUSIC };
class ChronosESP32 {
 public:
  ChronosESP32() {}
  ChronosESP32(String, int = 0) {}
  void begin() {}
  void loop() {}
  bool isRunning() { return true; }
  bool isConnected() { return false; }
  bool is24Hour() { return true; }
  int getMinute() { return 0; }
  String getTime(String = String()) { return String(); }
  Navigation& getNavigation() { static Navigation n; return n; }
  void setConnectionCallback(void (*)(bool)) {}
  void setNotificationCallback(void (*)(Notification)) {}
  void setConfigurationCallback(void (*)(Config, uint32_t, uint32_t)) {}
};
