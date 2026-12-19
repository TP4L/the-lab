// THE LAB film tagger logger for the M5Stack Tab5 (standalone touch pad).
// Watch the film on any screen, tap tags on the Tab5, import the SD card file into the web tool.
// Tap SYNC the moment you press play on the clip.
#include <Arduino.h>
#include <SD_MMC.h>
#include <M5Unified.h>
#include "lab_core.h"

using namespace lab;

static const uint32_t LIME = 0xC8F031, BONE = 0xE9E6DC, INK = 0x0B0B0B, GREY = 0x6E6C64, RED = 0xFF4D2E;

enum { UI_SYNC = 200, UI_QUICK = 201 };
struct Btn { int x, y, w, h; char label[28]; int id; uint32_t fill, ink; };
static Btn btns[40];
static int nb = 0;

static Tagger tag;
static uint32_t t0 = 0;
static bool clockOn = false, quickMode = false, sdOk = false;
static char path[32] = "";
static char rows[4][48];
static int nrows = 0;
static char msg[56] = "Tap SYNC when the clip starts";

static double now() { return clockOn ? (millis() - t0) / 1000.0 : 0.0; }

static void openLog() {
  SD_MMC.setPins(43, 44, 39, 40, 41, 42);   // Tab5 microSD (SDMMC): CLK, CMD, D0..D3
  sdOk = SD_MMC.begin("/sdcard", false);
  if (!sdOk) return;
  for (int i = 1; i < 1000; i++) {
    snprintf(path, sizeof path, "/LAB_%03d.CSV", i);
    if (!SD_MMC.exists(path)) break;
  }
  File f = SD_MMC.open(path, FILE_WRITE);
  if (f) { f.println("# LAB device log v1"); f.close(); }
}

static void commit(const char *row) {
  if (sdOk) { File f = SD_MMC.open(path, FILE_APPEND); if (f) { f.println(row); f.close(); } }
  for (int i = 3; i > 0; i--) strcpy(rows[i], rows[i - 1]);
  strncpy(rows[0], row, sizeof rows[0] - 1); rows[0][sizeof rows[0] - 1] = 0;
  if (nrows < 4) nrows++;
}

static void add(int x, int y, int w, int h, const char *label, int id, uint32_t fill = BONE, uint32_t ink = INK) {
  if (nb >= 40) return;
  Btn &b = btns[nb++]; b.x = x; b.y = y; b.w = w; b.h = h; b.id = id; b.fill = fill; b.ink = ink;
  strncpy(b.label, label, sizeof b.label - 1); b.label[sizeof b.label - 1] = 0;
}

static void layout() {
  nb = 0;
  auto &d = M5.Display;
  int W = d.width(), H = d.height(), m = 14, topH = 84;
  char c[16];
  add(W - 2 * 220 - 2 * m, m, 220, topH - m, clockOn ? "RESYNC" : "SYNC", UI_SYNC, LIME);
  add(W - 220 - m, m, 220, topH - m, quickMode ? "QUICK: ON" : "QUICK: OFF", UI_QUICK, quickMode ? LIME : BONE);
  int top = topH + m;
  int bottom = H - 130;
  if (!tag.active) {
    static const char ids[] = "SHTVPRDXJWLZ";
    static const char *names[] = {"SCRAMBLE", "HANDS", "THEM", "SERVE POINT", "POINT", "READY", "DRILL FEED",
                                  "FLAG OFF", "LIGHT OFF", "WON", "LOST", "UNDO"};
    int cols = 4, rowsN = 3, bw = (W - m * (cols + 1)) / cols, bh = (bottom - top - m * (rowsN - 1)) / rowsN;
    for (int i = 0; i < 12; i++) {
      bool lineBtn = i < 7;
      add(m + (i % cols) * (bw + m), top + (i / cols) * (bh + m), bw, bh, names[i], ids[i],
          lineBtn ? BONE : INK, lineBtn ? INK : LIME);
    }
    return;
  }
  const Field &f = tag.cur();
  if (f.keys[0] == 0) {                                   // numeric pad for score and blows
    static const char pad[] = "123456789-0<";
    int bw = 150, bh = (bottom - top - 3 * 10) / 4, x0 = m;
    for (int i = 0; i < 12; i++) {
      char l[4] = {pad[i] == '<' ? 'D' : pad[i], 0, 0, 0};
      if (pad[i] == '<') strcpy(l, "DEL");
      add(x0 + (i % 3) * (bw + 10), top + (i / 3) * (bh + 10), bw, bh, l, pad[i] == '<' ? 8 : pad[i], BONE);
    }
    add(x0 + 3 * (bw + 10) + 20, top, 260, bh * 2 + 10, "OK", '\n', LIME);
  } else {
    int n = (int)strlen(f.keys), cols = n <= 3 ? n : (n <= 6 ? 3 : 5), rowsN = (n + cols - 1) / cols;
    int bw = (W - m * (cols + 1)) / cols, bh = (bottom - top - m * (rowsN - 1)) / rowsN;
    if (bh > 220) bh = 220;
    for (int i = 0; i < n; i++) {
      optionLabel(f, i, c, sizeof c);
      add(m + (i % cols) * (bw + m), top + (i / cols) * (bh + m), bw, bh, c, f.keys[i], BONE);
    }
  }
  int by = H - 110, bw = (W - m * 5) / 4;
  add(m, by, bw, 96, "? CAN'T SEE", '/', INK, LIME);
  add(m * 2 + bw, by, bw, 96, "SKIP", '\n', INK, BONE);
  add(m * 3 + bw * 2, by, bw, 96, "BACK", 8, INK, BONE);
  add(m * 4 + bw * 3, by, bw, 96, "CANCEL", '`', RED, INK);
}

static void draw() {
  auto &d = M5.Display;
  layout();
  d.startWrite();
  d.fillScreen(BONE);
  d.fillRect(0, 0, d.width(), 84, INK);
  d.setTextDatum(middle_left);
  d.setFont(&fonts::Font4); d.setTextSize(1.6f); d.setTextColor(clockOn ? LIME : BONE);
  char hdr[48]; double t = now();
  snprintf(hdr, sizeof hdr, "%s %d:%04.1f", clockOn ? "REC" : "WAIT", (int)(t / 60), t - 60 * (int)(t / 60));
  d.drawString(hdr, 20, 42);
  d.setTextSize(1.0f); d.setTextColor(sdOk ? BONE : RED);
  d.drawString(sdOk ? path + 1 : "NO SD CARD: not saving", 330, 42);
  if (tag.active) {
    d.setTextColor(INK); d.setTextSize(1.2f);
    char top[80]; snprintf(top, sizeof top, "%s  %d of %d   %s", tag.def->name, tag.idx + 1, tag.def->n, tag.cur().name);
    d.fillRect(0, 84, d.width(), 0, INK);
    d.setTextDatum(top_left); d.drawString(top, 20, 90);
    if (tag.cur().keys[0] == 0) { d.setTextColor(INK); d.drawString(tag.ans[tag.idx], 700, 150); }
  } else {
    d.setTextColor(INK); d.setTextSize(1.0f); d.setTextDatum(top_left);
    char row[80]; snprintf(row, sizeof row, "%s", msg);
    d.drawString(row, 20, d.height() - 118);
    for (int i = 0; i < nrows && i < 2; i++) d.drawString(rows[i], 20, d.height() - 84 + i * 34);
  }
  d.setTextDatum(middle_center);
  for (int i = 0; i < nb; i++) {
    Btn &b = btns[i];
    d.fillRect(b.x, b.y, b.w, b.h, b.fill); d.drawRect(b.x, b.y, b.w, b.h, INK);
    d.drawRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, INK);
    d.setFont(&fonts::Font4); d.setTextSize(b.h > 150 ? 1.6f : 1.0f); d.setTextColor(b.ink);
    d.drawString(b.label, b.x + b.w / 2, b.y + b.h / 2);
  }
  d.endWrite();
}

static void quick(char type) {
  Tagger q; if (!q.begin(type, now())) return;
  char row[64]; q.format(row, sizeof row); commit(row);
  snprintf(msg, sizeof msg, "%s marked, fill in later", q.def->name);
}

static void press(int id) {
  if (id == UI_SYNC) { t0 = millis(); clockOn = true; snprintf(msg, sizeof msg, "Clock started"); return; }
  if (id == UI_QUICK) { quickMode = !quickMode; return; }
  if (tag.active) {
    Tagger::Ev ev = tag.key((char)id);
    if (ev == Tagger::DONE) { char row[96]; tag.format(row, sizeof row); commit(row); snprintf(msg, sizeof msg, "%s logged", tag.def->name); }
    else if (ev == Tagger::CANCELLED) snprintf(msg, sizeof msg, "Cancelled");
    return;
  }
  char u = (char)id;
  if (findDef(u) && u != 'Z') {
    if (!clockOn) { snprintf(msg, sizeof msg, "Tap SYNC first"); return; }
    if (quickMode) quick(u); else tag.begin(u, now());
    return;
  }
  char row[24];
  markerRow(row, sizeof row, now(), u); commit(row);
  snprintf(msg, sizeof msg, "%c logged", u);
}

void setup() {
  auto cfg = M5.config();
  M5.begin(cfg);
  if (M5.Display.height() > M5.Display.width()) M5.Display.setRotation(1);   // landscape
  openLog();
  draw();
}

void loop() {
  M5.update();
  static uint32_t lastDraw = 0;
  bool dirty = false;
  auto t = M5.Touch.getDetail();
  if (t.wasPressed()) {
    for (int i = 0; i < nb; i++) {
      Btn &b = btns[i];
      if (t.x >= b.x && t.x < b.x + b.w && t.y >= b.y && t.y < b.y + b.h) { press(b.id); dirty = true; break; }
    }
  }
  if (dirty || millis() - lastDraw > 500) { draw(); lastDraw = millis(); }
}
