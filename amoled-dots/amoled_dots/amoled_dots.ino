// Three dots on the round screen: Claude, ChatGPT, Grok.
// Tap a dot to ask the current question. Tap lower down to change the question.
// Board: Waveshare ESP32-S3-Touch-AMOLED-1.75 (not the 1.75C).
#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "Arduino_GFX_Library.h"
#include "TouchDrvCSTXXX.hpp"
#include "pin_config.h"
#include "secrets.h"

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCLK, LCD_SDIO0, LCD_SDIO1, LCD_SDIO2, LCD_SDIO3);
Arduino_CO5300 *gfx = new Arduino_CO5300(bus, LCD_RESET, 0, LCD_WIDTH, LCD_HEIGHT, 6, 0, 0, 0);
TouchDrvCST92xx touch;

struct Bot { const char *id; const char *label; uint16_t color; int x; };
const Bot BOTS[] = {
  {"claude",  "Claude",  RGB565(217, 119, 87),  103},
  {"chatgpt", "ChatGPT", RGB565(16, 163, 127),  233},
  {"grok",    "Grok",    RGB565(235, 235, 235), 363},
};
const int DOT_Y = 190, DOT_R = 48;

const char *QUESTIONS[] = {
  "Give me one basketball cue for my next possession.",
  "Tell me something interesting in two sentences.",
  "Give me a short pep talk.",
};
const int QUESTION_COUNT = sizeof(QUESTIONS) / sizeof(QUESTIONS[0]);
int question = 0;
bool onHome = true;

// Word-wrapped text, each line centred, inside the round screen.
void drawWrapped(const String &text, int y, uint16_t color, int perLine) {
  gfx->setTextSize(2);
  gfx->setTextColor(color);
  int start = 0;
  while (start < (int)text.length() && y < 400) {
    int end = min((int)text.length(), start + perLine);
    if (end < (int)text.length()) {
      int space = text.lastIndexOf(' ', end);
      if (space > start) end = space;
    }
    String line = text.substring(start, end);
    line.trim();
    gfx->setCursor((LCD_WIDTH - (int)line.length() * 12) / 2, y);
    gfx->print(line);
    y += 22;
    start = end;
  }
}

void drawHome() {
  gfx->fillScreen(RGB565_BLACK);
  for (const Bot &bot : BOTS) {
    gfx->fillCircle(bot.x, DOT_Y, DOT_R, bot.color);
    gfx->setTextSize(2);
    gfx->setTextColor(RGB565_WHITE);
    gfx->setCursor(bot.x - (int)strlen(bot.label) * 6, DOT_Y + DOT_R + 14);
    gfx->print(bot.label);
  }
  drawWrapped(QUESTIONS[question], 320, RGB565(150, 150, 150), 26);
  onHome = true;
}

void showMessage(const Bot &bot, const String &message) {
  gfx->fillScreen(RGB565_BLACK);
  gfx->fillCircle(LCD_WIDTH / 2, 52, 16, bot.color);
  drawWrapped(message, 90, RGB565_WHITE, 26);
  onHome = false;
}

String askServer(const Bot &bot) {
  if (WiFi.status() != WL_CONNECTED) return "No Wi-Fi yet. Check secrets.h.";

  JsonDocument request;
  request["bot"] = bot.id;
  request["question"] = QUESTIONS[question];
  String body;
  serializeJson(request, body);

  HTTPClient http;
  if (!http.begin(SERVER_URL)) return "Bad SERVER_URL.";
  http.setTimeout(60000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int status = http.POST(body);
  String result = "Can't reach the server (" + String(status) + ").";
  if (status > 0) {
    JsonDocument response;
    if (!deserializeJson(response, http.getString()) && response["answer"].is<const char *>()) {
      result = response["answer"].as<const char *>();
    }
  }
  http.end();
  return result;
}

// True once per new finger-down.
bool readTap(int16_t &x, int16_t &y) {
  static bool wasDown = false;
  int16_t xs[2], ys[2];
  bool down = touch.getPoint(xs, ys, 2) > 0;
  bool tapped = down && !wasDown;
  wasDown = down;
  if (tapped) { x = xs[0]; y = ys[0]; }
  return tapped;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(IIC_SDA, IIC_SCL);
  if (!gfx->begin()) Serial.println("Display failed to start");
  gfx->setBrightness(160);

  touch.setPins(TP_RESET, TP_INT);
  if (!touch.begin(Wire, CST92XX_SLAVE_ADDRESS, IIC_SDA, IIC_SCL)) Serial.println("Touch failed to start");
  touch.setMaxCoordinates(LCD_WIDTH, LCD_HEIGHT);
  touch.setMirrorXY(true, true);  // same as Waveshare's LVGL examples

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);  // reconnects on its own
  drawHome();
}

void loop() {
  int16_t x, y;
  if (readTap(x, y)) {
    Serial.printf("tap %d,%d\n", x, y);
    if (!onHome) {
      drawHome();
    } else if (y > 290) {
      question = (question + 1) % QUESTION_COUNT;
      drawHome();
    } else {
      for (const Bot &bot : BOTS) {
        if (abs(x - bot.x) <= 60 && abs(y - DOT_Y) <= 70) {
          showMessage(bot, "Thinking...");
          showMessage(bot, askServer(bot));
          break;
        }
      }
    }
  }
  delay(20);
}
