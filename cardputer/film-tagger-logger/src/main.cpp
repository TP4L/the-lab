// THE LAB film tagger logger for the M5Stack Cardputer (standalone).
// Watch the film on any screen, tag on the Cardputer, import the SD card file into the web tool.
//
//  Space   start / sync the clock: press it the moment you press play on the clip
//  S H T V P R D   start a line (Scramble, Hands, Them, Serve point, Point, Ready, Drill feed)
//  Shift + that key   mark the moment now and fill nothing in (web tool shows it blank)
//  X flag off   J hands light off   W / L point won / lost   Z undo last row
//  while answering: the letter shown, / = cannot see, Enter = skip, Del = back, ` = cancel
#include <Arduino.h>
#include <SPI.h>
#include <SD.h>
#include "M5Cardputer.h"
#include "lab_core.h"

using namespace lab;

static Tagger tag;
static uint32_t t0 = 0;            // millis at clock start
static bool clockOn = false;
static bool sdOk = false;
static char path[24] = "";
static char rows[4][40];           // last rows, newest at [0]
static int nrows = 0;
static char msg[40] = "Space = start clock";

static const uint16_t LIME = 0xC7C6, BONE = 0xEF3B, INK = 0x0000, GREY = 0x8410;

static double now() { return clockOn ? (millis() - t0) / 1000.0 : 0.0; }

static void openLog() {
  SPI.begin(40, 39, 14, 12);
  sdOk = SD.begin(12, SPI, 25000000);
  if (!sdOk) return;
  for (int i = 1; i < 1000; i++) {
    snprintf(path, sizeof path, "/LAB_%03d.CSV", i);
    if (!SD.exists(path)) break;
  }
  File f = SD.open(path, FILE_WRITE);
  if (f) { f.println("# LAB device log v1"); f.close(); }
}

static void commit(const char *row) {
  if (sdOk) { File f = SD.open(path, FILE_APPEND); if (f) { f.println(row); f.close(); } }
  for (int i = 3; i > 0; i--) strcpy(rows[i], rows[i - 1]);
  strncpy(rows[0], row, sizeof rows[0] - 1); rows[0][sizeof rows[0] - 1] = 0;
  if (nrows < 4) nrows++;
}

static void draw() {
  auto &d = M5Cardputer.Display;
  d.fillScreen(INK);
  d.setTextDatum(top_left);
  d.setTextColor(LIME);
  d.setTextSize(1);
  char hdr[48];
  double t = now();
  snprintf(hdr, sizeof hdr, "%s %d:%04.1f  %s", clockOn ? "REC" : "WAIT", (int)(t / 60), t - 60 * (int)(t / 60),
           sdOk ? path + 1 : "NO SD CARD");
  d.drawString(hdr, 4, 3);
  d.drawFastHLine(0, 15, 240, LIME);
  if (tag.active) {
    const Field &f = tag.cur();
    char top[40];
    snprintf(top, sizeof top, "%s %d/%d", tag.def->name, tag.idx + 1, tag.def->n);
    d.setTextColor(GREY); d.drawString(top, 4, 19);
    d.setTextColor(BONE); d.setTextSize(2); d.drawString(f.name, 4, 31);
    d.setTextSize(1);
    if (f.keys[0] == 0) {
      char buf[20]; snprintf(buf, sizeof buf, "> %s_", tag.ans[tag.idx]);
      d.setTextColor(LIME); d.setTextSize(2); d.drawString(buf, 4, 62); d.setTextSize(1);
      d.setTextColor(GREY); d.drawString("type it, Enter ok, Del erase", 4, 120);
    } else {
      int x = 4, y = 56;
      for (int i = 0; f.keys[i]; i++) {
        char lbl[24]; optionLabel(f, i, lbl, sizeof lbl);
        char item[32]; snprintf(item, sizeof item, "%c %s", toupper(f.keys[i]), lbl);
        int w = d.textWidth(item) + 10;
        if (x + w > 236) { x = 4; y += 14; }
        d.setTextColor(INK); d.fillRect(x - 2, y - 2, w - 4, 12, LIME); d.drawString(item, x, y);
        x += w;
      }
      d.setTextColor(GREY); d.drawString("/ ? cannot see  Ent skip  Del back  ` x", 4, 122);
    }
  } else {
    d.setTextColor(BONE);
    d.drawString("S scr H hands T them V serve", 4, 19);
    d.drawString("P point R ready D drill  Z undo", 4, 31);
    d.drawString("X flag off J light off W/L result", 4, 43);
    d.setTextColor(LIME); d.drawString(msg, 4, 58);
    d.setTextColor(GREY);
    for (int i = 0; i < nrows; i++) d.drawString(rows[i], 4, 74 + i * 12);
  }
}

static void quick(char type) {
  Tagger q; if (!q.begin(type, now())) return;
  char row[64]; q.format(row, sizeof row); commit(row);
  snprintf(msg, sizeof msg, "%s marked, fill in later", q.def->name);
}

static void idleKey(char c) {
  if (isupper((unsigned char)c) && findDef(c) && c != 'Z') { quick(c); return; }  // shift = quick mark
  char u = (char)toupper((unsigned char)c);
  if (findDef(u)) {
    if (!clockOn) { snprintf(msg, sizeof msg, "Press Space first"); return; }
    tag.begin(u, now()); return;
  }
  char row[24];
  switch (u) {
    case 'X': case 'J': case 'W': case 'L': case 'Z':
      markerRow(row, sizeof row, now(), u); commit(row);
      snprintf(msg, sizeof msg, u == 'Z' ? "Undo logged" : "%c logged", u); break;
    case ' ':
      t0 = millis(); clockOn = true; snprintf(msg, sizeof msg, "Clock started"); break;
  }
}

static void handleKey(char c) {
  if (tag.active) {
    Tagger::Ev ev = tag.key(c);
    if (ev == Tagger::DONE) {
      char row[96]; tag.format(row, sizeof row); commit(row);
      snprintf(msg, sizeof msg, "%s logged", tag.def->name);
    } else if (ev == Tagger::CANCELLED) snprintf(msg, sizeof msg, "Cancelled");
  } else idleKey(c);
}

void setup() {
  auto cfg = M5.config();
  M5Cardputer.begin(cfg, true);
  M5Cardputer.Display.setRotation(1);
  openLog();
  draw();
}

void loop() {
  M5Cardputer.update();
  static uint32_t lastDraw = 0;
  bool dirty = false;
  if (M5Cardputer.Keyboard.isChange() && M5Cardputer.Keyboard.isPressed()) {
    auto st = M5Cardputer.Keyboard.keysState();
    for (auto c : st.word) handleKey(c);
    for (auto h : st.hid_keys) if (h == 0x2C) handleKey(' ');   // space bar
    if (st.enter) handleKey('\n');
    if (st.del) handleKey(8);
    dirty = true;
  }
  if (dirty || millis() - lastDraw > 250) { draw(); lastDraw = millis(); }
}
