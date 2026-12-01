// Syntax-check stub: mirrors the Arduino core API subset used by generated firmware (as understood from public docs).
// It validates the generated C++ is self-consistent. It does NOT prove compatibility with real libraries.
#pragma once
#include <cstdint>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <cstdarg>
#define PROGMEM
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define SERIAL_8N1 0
#define memcpy_P memcpy
#define pgm_read_byte(a) (*(const uint8_t*)(a))
#define pgm_read_word(a) (*(const uint16_t*)(a))
struct __FlashStringHelper;
#define F(s) (reinterpret_cast<const __FlashStringHelper*>(s))
class String {
 public:
  char buf[8] = {0};
  String() {}
  String(const char*) {}
  String(int) {}
  unsigned length() const { return 0; }
  char charAt(unsigned) const { return 0; }
  char operator[](unsigned) const { return 0; }
  void remove(unsigned) {}
  void remove(unsigned, unsigned) {}
  String substring(unsigned) const { return String(); }
  String substring(unsigned, unsigned) const { return String(); }
  const char* c_str() const { return buf; }
  String& operator+=(const String&) { return *this; }
  String& operator+=(const char*) { return *this; }
};
class Print_ {
 public:
  void begin(unsigned long) {}
  void begin(unsigned long, int, int, int) {}
  void println(const char*) {}
  void println(const __FlashStringHelper*) {}
};
class HardwareSerial : public Print_ {};
static HardwareSerial Serial;
static HardwareSerial Serial1;
inline void pinMode(uint8_t, uint8_t) {}
inline int& stubPin() { static int v = 0; return v; }
inline int digitalRead(uint8_t) { return stubPin(); }
inline void digitalWrite(uint8_t, uint8_t) {}
inline uint32_t& stubNow() { static uint32_t t = 0; return t; }
inline uint32_t millis() { return stubNow(); }
inline void delay(uint32_t) {}
inline void tone(uint8_t, unsigned) {}
inline void noTone(uint8_t) {}
inline uint32_t touchRead(uint8_t) { return 0; }
struct EspClass { void restart() {} };
static EspClass ESP;
