#include "lab_core.h"
#include <assert.h>
#include <string>
using namespace lab;
static std::string run(char type, const char *keys, double t = 12.44) {
  Tagger g; assert(g.begin(type, t));
  Tagger::Ev ev = Tagger::NONE;
  for (const char *k = keys; *k; k++) ev = g.key(*k == '_' ? '\n' : *k == '<' ? 8 : *k);
  char row[96]; g.format(row, sizeof row);
  return std::string(row) + (g.active ? " [active]" : ev == Tagger::CANCELLED ? " [cancelled]" : " [done]");
}
int main() {
  // full scramble: player 1, served, transition, D, balance, forced, float, 2, lost
    printf("%s\n", run('S', "1stdbff2l").c_str());
  assert(run('S', "1stdbff2l") == "12.4,S,1,s,t,d,b,f,f,2,l [done]");
  // skip, cannot-see, wrong keys ignored, back-up and fix
  printf("%s\n", run('S', "1_k/xx").c_str());
  assert(run('S', "1_k/xx") == "12.4,S,1,,k,/,,,,, [active]");
  printf("%s\n", run('R', "tr<<ch").c_str());   // set feet t, paddle r, back twice, redo feet c, paddle h? (h invalid for paddle)
  // text fields: point with score typed, backspace, comma ignored
  printf("%s\n", run('P', "13-5<4_s w").c_str());
  assert(run('P', "13-5<4_sw") == "12.4,P,1,3-4,s,w [done]");
  assert(run('H', "6_yew") == "12.4,H,6,y,e,w [done]");
  assert(run('S', "1s`").find("[cancelled]") != std::string::npos);
  printf("%s\n", run('D', "dyxbn").c_str());
  char m[16]; markerRow(m, sizeof m, 5.04, 'X'); assert(std::string(m) == "5.0,X");
  assert(findDef('s') && !findDef('q'));
  char lab[24]; optionLabel(findDef('S')->f[2], 1, lab, sizeof lab); assert(std::string(lab) == "Transition");
  puts("core ok"); return 0;
}
