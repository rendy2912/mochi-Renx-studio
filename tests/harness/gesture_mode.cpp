// Host harness: runs the GENERATED gesture detector and mode manager with a simulated clock and touch pin.
// Compiled against tests/stubs and the firmware generated for a test project.
#include "config.h"
#include "display.h"
#include "mode_manager.h"
#include "audio.h"
#include "animations.h"
#include "expressions.h"
#include "interactions.h"
#include <vector>
#include <string>

static std::vector<std::string> modeLog;
void onModeChanged(MochiMode m) { static const char* n[] = {"IDLE", "INTRO", "EXPRESSION", "CLOCK", "NAVIGATION", "NOTIFICATION", "SETTINGS"}; modeLog.push_back(n[m]); }

static std::vector<int> gestures;
static void step(uint32_t ms, bool pressed) {  // advance 1 ms at a time so debounce/timers behave
  for (uint32_t i = 0; i < ms; i++) {
    stubNow()++; stubPin() = pressed ? 1 : 0;
    uint8_t g = touchPoll(stubNow());
    if (g) gestures.push_back(g);
    modeUpdate(stubNow());
  }
}
static void tap() { step(80, true); step(80, false); }
static void settle() { step(1200, false); }
static std::string dump() { std::string s; for (int g : gestures) s += std::to_string(g) + ","; gestures.clear(); return s; }
static std::string modes() { std::string s; for (auto& m : modeLog) s += m + ","; modeLog.clear(); return s; }

int main() {
  // 1) single tap -> TAP1 only after the multi-tap window (350 ms)
  tap(); settle(); printf("single=%s\n", dump().c_str());
  // 2) double / triple / quadruple taps
  tap(); tap(); settle(); printf("double=%s\n", dump().c_str());
  tap(); tap(); tap(); settle(); printf("triple=%s\n", dump().c_str());
  tap(); tap(); tap(); tap(); printf("quad_immediate=%s\n", dump().c_str());   // MAX_TAPS reached: fires without waiting
  settle(); dump();
  // 3) long press fires once while held, and nothing extra on release
  step(900, true); step(200, false); settle(); printf("long=%s\n", dump().c_str());
  // 4) tap then long press: only LONG (pending tap is discarded)
  tap(); step(900, true); step(100, false); settle(); printf("tap_then_long=%s\n", dump().c_str());
  // 5) contact bounce shorter than the debounce time is ignored
  for (int i = 0; i < 5; i++) { step(5, true); step(5, false); } settle(); printf("bounce=%s\n", dump().c_str());
  // 6) mode priorities: expression (20) cannot override notification (40); settings (60) beats both
  modeLog.clear();
  modeRequest(MODE_NOTIFICATION, 5000);
  bool a = modeRequest(MODE_EXPRESSION, 1000);
  bool b = modeRequest(MODE_SETTINGS, 0);
  printf("prio=expr_over_notif=%d settings_over_notif=%d now=%d\n", a, b, (int)modeCurrent());
  // 7) return-to-previous: clock (persistent) -> expression (timed) -> back to clock
  modeEnd(MODE_SETTINGS);            // back to IDLE (settings 'previous' was NOTIFICATION which is timed -> its ret)
  modeSwitch(MODE_IDLE, 0, MODE_IDLE, 0);
  modeRequest(MODE_CLOCK, 0);
  modeRequest(MODE_EXPRESSION, 1000);
  printf("during_expr=%d\n", (int)modeCurrent());
  step(1001, false);
  printf("after_expr=%d\n", (int)modeCurrent());
  // 8) re-requesting a persistent mode that is current via modeEnd returns to idle
  modeEnd(MODE_CLOCK); printf("after_clock_end=%d\n", (int)modeCurrent());
  // 9) a persistent mode that ended while hidden is not returned to
  modeRequest(MODE_NAVIGATION, 0); modeRequest(MODE_NOTIFICATION, 500); modeEnd(MODE_NAVIGATION); step(501, false);
  printf("nav_ended_while_hidden=%d\n", (int)modeCurrent());
  return 0;
}
