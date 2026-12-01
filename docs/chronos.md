# Chronos integration

Reference: <https://github.com/fbiego/chronos-esp32>, `api.md`, library version **1.9.1**, inspected before implementation.
Dependencies per its README: **ESP32Time** and **NimBLE-Arduino**. ESP32-class boards with BLE only.

## API used (all documented in api.md)
`ChronosESP32(String name)`, `begin()`, `loop()`, `isRunning()`, `isConnected()`, `is24Hour()`, `getTime(format)`, `getMinute()`,
`getNavigation()` (fields `active`, `hasIcon`, `distance`, `duration`, `eta`, `title`, `directions`, `icon[288]`),
`setConnectionCallback(void(*)(bool))`, `setNotificationCallback(void(*)(Notification))`,
`setConfigurationCallback(void(*)(Config,uint32_t,uint32_t))`, events `CF_TIME`, `CF_NAV_DATA`, `CF_NAV_ICON`, `Notification{app,title,message}`.
A test fails the build if generated code calls any `watch.*` function outside this list.

## Deliberate decisions
* `getNavigationIcon()` is declared in the header but **not implemented** in this version, so the firmware reads `getNavigation().icon` instead.
* Chronos gives the manoeuvre as a **48x48 1-bpp icon plus text**, not a turn enum. The firmware draws the icon; it does not invent left/right/straight logic.
  The icon is hidden on 32-px-high displays. The mapping of `title` vs `directions` to on-screen text is not documented by the library and is shown as-is.
* Time sync is `CF_TIME` with `a == 1` (RTC set). Time is formatted with `getTime("%H:%M")` / `"%I:%M"`.
* Bluetooth on/off is applied at boot (no `begin()` when disabled). The menu saves and **restarts** on change, because re-starting BLE after `stop()` is not described in the docs.
* Callbacks run on the BLE task; they only set flags / copy into hand-off buffers consumed by `loop()`.
* Device name via the constructor (1-24 printable ASCII chars; the 24 limit is this engine's conservative rule, not a documented Chronos limit).
* Not verified on hardware or with the real library. Pair from the Chronos app (Watches tab), not phone Bluetooth settings.
