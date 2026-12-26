// Dots on the round screen: Claude, ChatGPT, Grok, and To-do (needs the iPhone app).
// Tap a dot to ask the current question. Hold a dot and speak to send your own
// task (Wi-Fi only). Tap lower down to change the question.
// Copy es7210.cpp, es7210.h and audio_hal.h from Waveshare's ES7210 example here.
// Sends through your phone over Bluetooth if it is connected, otherwise over Wi-Fi.
// Board: Waveshare ESP32-S3-Touch-AMOLED-1.75C or 1.75. Use pin_config.h from that board's repo.
#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <driver/i2s.h>
#include "es7210.h"
#include "Arduino_GFX_Library.h"
#include "TouchDrvCSTXXX.hpp"
#include "pin_config.h"
#include "secrets.h"

#ifdef TP_RST  // the 1.75C's pin_config.h uses this name
#define TP_RESET TP_RST
#endif

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCLK, LCD_SDIO0, LCD_SDIO1, LCD_SDIO2, LCD_SDIO3);
Arduino_CO5300 *gfx = new Arduino_CO5300(bus, LCD_RESET, 0, LCD_WIDTH, LCD_HEIGHT, 6, 0, 0, 0);
TouchDrvCST92xx touch;

struct Bot { const char *id; const char *label; uint16_t color; int x; };
const Bot BOTS[] = {
  {"claude",  "Claude",  RGB565(217, 119, 87),  103},
  {"chatgpt", "ChatGPT", RGB565(16, 163, 127),  233},
  {"grok",    "Grok",    RGB565(235, 235, 235), 363},
};
const int DOT_Y = 220, DOT_R = 48;
const Bot TODO = {"todo", "To-do", RGB565(80, 140, 255), 233};
const int TODO_Y = 85, TODO_R = 34;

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
  gfx->fillCircle(TODO.x, TODO_Y, TODO_R, TODO.color);
  gfx->setTextColor(RGB565_WHITE);
  gfx->setCursor(TODO.x - 30, TODO_Y + TODO_R + 8);
  gfx->print(TODO.label);
  drawWrapped(QUESTIONS[question], 340, RGB565(150, 150, 150), 26);
  onHome = true;
}

void showMessage(const Bot &bot, const String &message) {
  gfx->fillScreen(RGB565_BLACK);
  gfx->fillCircle(LCD_WIDTH / 2, 52, 16, bot.color);
  drawWrapped(message, 90, RGB565_WHITE, 26);
  onHome = false;
}

// ---- Bluetooth: the phone page (server/phone.html) relays to the server ----
#define BLE_SERVICE "8a7d0001-5d0c-4f7a-9d55-2f6c1b0e7a10"
#define BLE_ASK     "8a7d0002-5d0c-4f7a-9d55-2f6c1b0e7a10"  // board -> phone
#define BLE_ANSWER  "8a7d0003-5d0c-4f7a-9d55-2f6c1b0e7a10"  // phone -> board

BLEServer *bleServer;
BLECharacteristic *askChar;
QueueHandle_t answerBytes;  // filled by the Bluetooth task, read by loop()

class AnswerCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    String chunk = characteristic->getValue();
    for (size_t i = 0; i < chunk.length(); i++) {
      char c = chunk[i];
      xQueueSend(answerBytes, &c, 0);
    }
  }
};

void startBluetooth() {
  answerBytes = xQueueCreate(1024, sizeof(char));
  BLEDevice::init("AMOLED dots");
  bleServer = BLEDevice::createServer();
  bleServer->advertiseOnDisconnect(true);
  BLEService *service = bleServer->createService(BLE_SERVICE);
  askChar = service->createCharacteristic(BLE_ASK, BLECharacteristic::PROPERTY_NOTIFY);
  askChar->addDescriptor(new BLE2902());
  BLECharacteristic *answerChar = service->createCharacteristic(BLE_ANSWER, BLECharacteristic::PROPERTY_WRITE);
  answerChar->setCallbacks(new AnswerCallbacks());
  service->start();
  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(BLE_SERVICE);
  advertising->setScanResponse(true);
  BLEDevice::startAdvertising();
}

// Messages are one line each: "id|bot|question" out, "id|answer" back.
String askPhone(const Bot &bot) {
  static int requestId = 0;
  String id = String(++requestId);
  xQueueReset(answerBytes);

  String message = id + "|" + bot.id + "|" + QUESTIONS[question] + "\n";
  for (size_t i = 0; i < message.length(); i += 20) {  // 20 bytes fits any phone
    String chunk = message.substring(i, min(i + 20, (size_t)message.length()));
    askChar->setValue(chunk);
    askChar->notify();
    delay(20);
  }

  String line;
  unsigned long started = millis();
  while (millis() - started < 60000 && bleServer->getConnectedCount() > 0) {
    char c;
    if (xQueueReceive(answerBytes, &c, pdMS_TO_TICKS(100)) != pdTRUE) continue;
    if (c != '\n') {
      if (line.length() < 600) line += c;
    } else if (line.startsWith(id + "|")) {
      return line.substring(id.length() + 1);
    } else {
      line = "";  // a late reply to an earlier question
    }
  }
  return "No reply from the phone.";
}

String askServer(const Bot &bot) {
  if (WiFi.status() != WL_CONNECTED) {
    if (bleServer->getConnectedCount() > 0) return askPhone(bot);
    return "Connect your phone, or check Wi-Fi in secrets.h.";
  }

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

// ---- Voice: hold a dot, talk, let go ----
const int SAMPLE_RATE = 16000, MAX_SECONDS = 10;
int16_t *recording;  // mono, kept in PSRAM

void startMicrophones() {
  audio_hal_codec_config_t cfg = {};
  cfg.adc_input = AUDIO_HAL_ADC_INPUT_ALL;
  cfg.codec_mode = AUDIO_HAL_CODEC_MODE_ENCODE;
  cfg.i2s_iface.mode = AUDIO_HAL_MODE_SLAVE;
  cfg.i2s_iface.fmt = AUDIO_HAL_I2S_NORMAL;
  cfg.i2s_iface.samples = AUDIO_HAL_16K_SAMPLES;
  cfg.i2s_iface.bits = AUDIO_HAL_BIT_LENGTH_16BITS;
  es7210_adc_init(&Wire, &cfg);
  es7210_adc_config_i2s(cfg.codec_mode, &cfg.i2s_iface);
  es7210_adc_set_gain((es7210_input_mics_t)(ES7210_INPUT_MIC1 | ES7210_INPUT_MIC2), GAIN_30DB);
  es7210_adc_ctrl_state(cfg.codec_mode, AUDIO_HAL_CTRL_START);

  i2s_config_t config = {};
  config.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  config.sample_rate = SAMPLE_RATE;
  config.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT;
  config.channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT;
  config.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  config.dma_buf_count = 8;
  config.dma_buf_len = 256;
  config.mclk_multiple = I2S_MCLK_MULTIPLE_256;
  i2s_pin_config_t pins = {};
  pins.mck_io_num = PIN_ES7210_MCLK;
  pins.bck_io_num = PIN_ES7210_BCLK;
  pins.ws_io_num = PIN_ES7210_LRCK;
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = PIN_ES7210_DIN;
  i2s_driver_install(I2S_NUM_1, &config, 0, NULL);
  i2s_set_pin(I2S_NUM_1, &pins);
  recording = (int16_t *)ps_malloc(SAMPLE_RATE * MAX_SECONDS * sizeof(int16_t));
}

// Finger on the glass, ignoring gaps shorter than 150 ms.
bool fingerDown(int16_t &x, int16_t &y) {
  static unsigned long lastSeen = 0;
  static bool down = false;
  int16_t xs[2], ys[2];
  if (touch.getPoint(xs, ys, 2) > 0) {
    x = xs[0]; y = ys[0];
    lastSeen = millis();
    down = true;
  } else if (millis() - lastSeen > 150) {
    down = false;
  }
  return down;
}

// Records until the finger lifts or the buffer is full. Returns the sample count.
size_t record() {
  static int16_t stereo[1024];
  size_t bytes = 0, count = 0;
  const size_t maxCount = SAMPLE_RATE * MAX_SECONDS;
  for (int i = 0; i < 8; i++) i2s_read(I2S_NUM_1, stereo, sizeof(stereo), &bytes, pdMS_TO_TICKS(5));  // drop old audio
  int16_t x, y;
  while (count < maxCount && fingerDown(x, y)) {
    i2s_read(I2S_NUM_1, stereo, sizeof(stereo), &bytes, portMAX_DELAY);
    for (size_t i = 0; i + 1 < bytes / 2 && count < maxCount; i += 2) recording[count++] = stereo[i];
  }
  return count;
}

String askByVoice(const Bot &bot, size_t samples) {
  if (WiFi.status() != WL_CONNECTED) return "Voice needs Wi-Fi.";
  HTTPClient http;
  String url = SERVER_URL;
  url.replace("/ask", "/voice?bot=" + String(bot.id));
  if (!http.begin(url)) return "Bad SERVER_URL.";
  http.setTimeout(60000);
  http.addHeader("Content-Type", "application/octet-stream");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int status = http.POST((uint8_t *)recording, samples * sizeof(int16_t));
  String result = "Can't reach the server (" + String(status) + ").";
  if (status > 0) {
    JsonDocument response;
    if (!deserializeJson(response, http.getString()) && response["answer"].is<const char *>()) {
      result = response["answer"].as<const char *>();
      if (response["heard"].is<const char *>()) {
        String heard = response["heard"].as<const char *>();
        if (heard.length() > 60) heard = heard.substring(0, 57) + "...";
        result = "\"" + heard + "\"  >  " + result;
      }
    }
  }
  http.end();
  return result;
}

// The phone sends the list with a tab between items: one item per line here.
void showTodos() {
  showMessage(TODO, "Loading...");
  if (bleServer->getConnectedCount() == 0) {
    showMessage(TODO, "Open the Board app on your phone.");
    return;
  }
  String list = askPhone(TODO);
  gfx->fillScreen(RGB565_BLACK);
  gfx->fillCircle(LCD_WIDTH / 2, 52, 16, TODO.color);
  gfx->setTextSize(2);
  gfx->setTextColor(RGB565_WHITE);
  int y = 100, start = 0;
  while (start < (int)list.length() && y < 390) {
    int end = list.indexOf('\t', start);
    if (end < 0) end = list.length();
    String item = list.substring(start, end);
    if (item.length() > 28) item = item.substring(0, 26) + "..";
    gfx->setCursor((LCD_WIDTH - (int)item.length() * 12) / 2, y);
    gfx->print(item);
    y += 26;
    start = end + 1;
  }
}

const Bot *dotAt(int16_t x, int16_t y) {
  for (const Bot &bot : BOTS) {
    if (abs(x - bot.x) <= 60 && abs(y - DOT_Y) <= 70) return &bot;
  }
  return nullptr;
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

  startMicrophones();
  startBluetooth();
  if (strlen(WIFI_SSID) > 0) WiFi.begin(WIFI_SSID, WIFI_PASSWORD);  // reconnects on its own
  drawHome();
}

void loop() {
  static bool pressed = false;
  static unsigned long pressedAt = 0;
  static int16_t startX = 0, startY = 0;
  int16_t x = startX, y = startY;
  bool down = fingerDown(x, y);

  if (down && !pressed) {
    pressed = true;
    pressedAt = millis();
    startX = x; startY = y;
    Serial.printf("tap %d,%d\n", x, y);
  } else if (down && onHome && millis() - pressedAt > 450 && dotAt(startX, startY)) {
    const Bot &bot = *dotAt(startX, startY);  // held on a dot: record
    showMessage(bot, "Listening... let go when done.");
    size_t samples = record();
    showMessage(bot, "Thinking...");
    showMessage(bot, askByVoice(bot, samples));
    while (fingerDown(x, y)) delay(20);
    pressed = false;
  } else if (!down && pressed) {  // short tap
    pressed = false;
    if (!onHome) {
      drawHome();
    } else if (abs(startX - TODO.x) <= 55 && abs(startY - TODO_Y) <= 55) {
      showTodos();
    } else if (startY > 310) {
      question = (question + 1) % QUESTION_COUNT;
      drawHome();
    } else if (const Bot *bot = dotAt(startX, startY)) {
      showMessage(*bot, "Thinking...");
      showMessage(*bot, askServer(*bot));
    }
  }
  delay(20);
}
