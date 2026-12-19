// THE LAB film tagger keypad for the M5Stack Cardputer.
// Plug the Cardputer into the computer or tablet playing the film tagger page.
// It shows up as a USB keyboard and the screen shows the tagging keys.
// The G0 button on top flips between the two help pages.
#include <Arduino.h>
#include "M5Cardputer.h"
#include "USB.h"
#include "USBHIDKeyboard.h"

USBHIDKeyboard Keyboard;

static const char *PAGES[2][7] = {
    {"S scramble   X flag off", "H hands      J light off", "T them       V serve pt",
     "P point      W/L result", "R ready      D drill feed", "Z undo       / = ?", "Enter skip   Del back"},
    {"Space  play / pause", ",  .   back / fwd 1 s", ";  '   back / fwd frame",
     "-  =   slower / faster", "`      cancel a line", "Answer each prompt with", "the letter on screen."}};
static int page = 0;

static void drawPage() {
  auto &d = M5Cardputer.Display;
  d.fillScreen(BLACK);
  d.setTextSize(1);
  d.setTextColor(0x76F9); // LAB teal
  d.drawString(page == 0 ? "THE LAB  TAG KEYS  1/2" : "THE LAB  CLIP KEYS  2/2", 6, 4);
  d.setTextColor(WHITE);
  for (int i = 0; i < 7; i++) d.drawString(PAGES[page][i], 6, 24 + i * 15);
}

void setup() {
  auto cfg = M5.config();
  M5Cardputer.begin(cfg, true);
  M5Cardputer.Display.setRotation(1);
  M5Cardputer.Display.setFont(&fonts::FreeMonoBold9pt7b);
  drawPage();
  Keyboard.begin();
  USB.begin();
}

void loop() {
  M5Cardputer.update();
  if (M5Cardputer.BtnA.wasPressed()) {
    page = 1 - page;
    drawPage();
  }
  if (M5Cardputer.Keyboard.isChange()) {
    if (M5Cardputer.Keyboard.isPressed()) {
      Keyboard_Class::KeysState status = M5Cardputer.Keyboard.keysState();
      KeyReport report = {0};
      report.modifiers = status.modifiers;
      uint8_t n = 0;
      for (auto k : status.hid_keys) {
        if (n < 6) report.keys[n++] = k;
      }
      Keyboard.sendReport(&report);
    } else {
      Keyboard.releaseAll();
    }
  }
}
