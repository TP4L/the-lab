// THE LAB film tagger: shared tagging engine for the Cardputer and Tab5 loggers.
// Plain C++ with no hardware calls, so it also builds and tests on a computer.
// Answers are logged as the same key letters the web tool uses, one CSV row per line:
//   12.4,S,1,s,t,d,b,f,2,l      time in seconds, line type, then one answer per field
//   ""  = skipped, "/" = cannot see (?), text fields (score, blows) are raw
// Marker rows: X flag off, J hands light off, W point won, L point lost, Z undo last row.
#pragma once
#include <stdio.h>
#include <string.h>
#include <ctype.h>

namespace lab {

struct Field { const char *name; const char *keys; const char *labels; };  // keys "" = typed text
struct LineDef { char type; const char *name; int n; Field f[9]; };

static const LineDef DEFS[] = {
  {'S', "Scramble", 9, {
    {"Player", "12", "Player 1|Player 2"},
    {"Side", "sr", "Served|Returned"},
    {"Phase", "otkh", "Opening|Transition|Kitchen|Hands"},
    {"State", "dno", "D they dictate|N nobody|O we do"},
    {"Trigger", "bls", "Balance|Line|Shape"},
    {"Cause", "sf", "Self|Forced"},
    {"First ball", "mfu", "Miss|Float|Up"},
    {"Contacts to stabilize", "123n", "1|2|3+|Never"},
    {"Result", "wl", "W|L"}}},
  {'H', "Hands", 4, {
    {"Blows traded", "", ""},
    {"Flag on during it", "yn", "Y|N"},
    {"Ended", "rep", "Reset|Early reset|Point over"},
    {"Result", "wl", "W|L"}}},
  {'T', "Them", 2, {
    {"Cause", "wt", "We forced|They did"},
    {"Result", "wl", "W|L"}}},
  {'V', "Serve point", 1, {
    {"Made the line", "yn", "Y|N"}}},
  {'P', "Point", 4, {
    {"Game", "123456789", "1|2|3|4|5|6|7|8|9"},
    {"Score before (us-them)", "", ""},
    {"Side", "sr", "Served|Returned"},
    {"Won or lost", "wl", "Won|Lost"}}},
  {'R', "Ready", 5, {
    {"Feet", "stc", "Set|Timed|Caught"},
    {"Paddle", "rd", "Ready|Down"},
    {"Face", "hl", "Held|Loose"},
    {"Reach", "yn", "Y|N"},
    {"Ball", "sfm", "Solid|Float|Miss"}}},
  {'D', "Drill feed", 5, {
    {"Pitch", "dfm", "Dead|Float|Miss"},
    {"Wait", "ynx", "Y|N|n/a"},
    {"Catch", "stcmx", "Set|Timed|Caught|Miss|n/a"},
    {"Entry", "brn", "Balanced|Rushed|None"},
    {"Together", "ynx", "Y|N|n/a"}}},
};
static const int NDEFS = sizeof(DEFS) / sizeof(DEFS[0]);

inline const LineDef *findDef(char type) {
  type = (char)toupper((unsigned char)type);
  for (int i = 0; i < NDEFS; i++) if (DEFS[i].type == type) return &DEFS[i];
  return nullptr;
}

// The label for option number i of a field ("Opening|Transition|..." -> "Transition").
inline void optionLabel(const Field &f, int i, char *out, int n) {
  const char *p = f.labels;
  for (int k = 0; k < i && p; k++) { p = strchr(p, '|'); if (p) p++; }
  if (!p) { out[0] = 0; return; }
  const char *e = strchr(p, '|');
  int len = e ? (int)(e - p) : (int)strlen(p);
  if (len > n - 1) len = n - 1;
  memcpy(out, p, len); out[len] = 0;
}

struct Tagger {
  enum Ev { NONE, ADVANCED, DONE, CANCELLED };
  bool active = false;
  const LineDef *def = nullptr;
  int idx = 0, tlen = 0;
  double t = 0;
  char ans[9][12];

  bool begin(char type, double now) {
    def = findDef(type);
    if (!def) return false;
    t = now; idx = 0; tlen = 0; active = true;
    memset(ans, 0, sizeof(ans));
    return true;
  }
  const Field &cur() const { return def->f[idx]; }
  bool isText() const { return cur().keys[0] == 0; }

  Ev advance() {
    idx++;
    if (idx >= def->n) { active = false; return DONE; }
    tlen = (int)strlen(ans[idx]);
    return ADVANCED;
  }
  // One key press. '`' or ESC cancels, backspace goes back, Enter skips ('\n').
  Ev key(char k) {
    if (!active) return NONE;
    if (k == '`' || k == 27) { active = false; return CANCELLED; }
    if (k == 8 || k == 127) {
      if (isText() && tlen > 0) { ans[idx][--tlen] = 0; return NONE; }
      if (idx > 0) { idx--; tlen = (int)strlen(ans[idx]); }
      return NONE;
    }
    if (k == '\n' || k == '\r') return advance();  // text keeps what was typed, option stays blank
    if (isText()) {
      if (isprint((unsigned char)k) && k != ',' && tlen < 10) { ans[idx][tlen++] = k; ans[idx][tlen] = 0; }
      return NONE;
    }
    if (k == '/' || k == '?') { strcpy(ans[idx], "/"); return advance(); }
    char lk = (char)tolower((unsigned char)k);
    if (strchr(cur().keys, lk)) { ans[idx][0] = lk; ans[idx][1] = 0; return advance(); }
    return NONE;
  }
  // The finished CSV row (no newline). Also usable for a quick log with everything blank.
  void format(char *out, int n) const {
    int w = snprintf(out, n, "%.1f,%c", t, def->type);
    for (int i = 0; i < def->n && w < n - 1; i++) w += snprintf(out + w, n - w, ",%s", ans[i]);
  }
};

inline void markerRow(char *out, int n, double t, char what) { snprintf(out, n, "%.1f,%c", t, what); }

}  // namespace lab
