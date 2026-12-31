/*
  THE LAB · Body Scan probe
  Board:   Adafruit ESP32 Feather V2 (any ESP32 with Bluetooth LE works; change the pins)
  Sensors: 5 kg load cell + HX711  -> pressing force
           MyoWare 2.0 (ENV pin)   -> muscle activity
           MLX90614 / GY-906 (I2C) -> skin temperature

  Sends one 12-byte packet 20 times a second over Bluetooth LE:
    float32 force_kg, float32 emg_mV, float32 skin_temp_C   (little-endian)
  A missing sensor sends NaN for its value. Write the letter 't' to the command
  characteristic to zero the load cell.

  Libraries (Arduino Library Manager):
    "HX711" by Bogdan Necula, "Adafruit MLX90614 Library"

  SAFETY: run from the battery only. Never wear the electrodes while the board
  is plugged into a charger or a computer.

  This sketch has not been run on hardware yet. Check the pin numbers against
  the labels on your board before powering the sensors.
*/
#include <Arduino.h>
#include <Wire.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <HX711.h>
#include <Adafruit_MLX90614.h>

// ---- pins (Feather V2 labels) ----
const int PIN_HX_DOUT = 33;   // HX711 DT
const int PIN_HX_SCK  = 32;   // HX711 SCK
const int PIN_EMG     = 34;   // A2: MyoWare ENV. Must be an ADC1 pin.

// ---- load cell scale ----
// Raw HX711 counts per kilogram. 5 kg bar cells are usually near this value;
// the app's Calibrate button corrects the remainder, so it only has to be close.
const float COUNTS_PER_KG = 420000.0f;

#define SERVICE_UUID "7a1e0001-5b0d-4c8e-9f3a-2d6c1b9e4a10"
#define DATA_UUID    "7a1e0002-5b0d-4c8e-9f3a-2d6c1b9e4a10"
#define CMD_UUID     "7a1e0003-5b0d-4c8e-9f3a-2d6c1b9e4a10"

HX711 scale;
Adafruit_MLX90614 mlx;
BLECharacteristic *dataChar = nullptr;
bool haveScale = false, haveTemp = false, connected = false;
volatile bool tareRequested = false;
float lastForce = NAN, lastTemp = NAN;
uint32_t lastSend = 0, lastTempRead = 0;

class ServerEvents : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; }
  void onDisconnect(BLEServer *server) override { connected = false; server->getAdvertising()->start(); }
};
class CmdEvents : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String v = String(c->getValue().c_str());
    if (v.length() && (v[0] == 't' || v[0] == 'T')) tareRequested = true;
  }
};

void setup() {
  Serial.begin(115200);

#ifdef NEOPIXEL_I2C_POWER
  pinMode(NEOPIXEL_I2C_POWER, OUTPUT);       // Feather V2: powers the I2C pull-ups
  digitalWrite(NEOPIXEL_I2C_POWER, HIGH);
#endif
  Wire.begin();
  haveTemp = mlx.begin();

  scale.begin(PIN_HX_DOUT, PIN_HX_SCK);
  haveScale = scale.wait_ready_timeout(1000);
  if (haveScale) { scale.set_scale(COUNTS_PER_KG); scale.tare(10); }

  analogReadResolution(12);
  analogSetPinAttenuation(PIN_EMG, ADC_11db);  // full 0-3.3 V range

  BLEDevice::init("LAB Body Probe");
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerEvents());
  BLEService *service = server->createService(SERVICE_UUID);
  dataChar = service->createCharacteristic(DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  dataChar->addDescriptor(new BLE2902());
  BLECharacteristic *cmd = service->createCharacteristic(CMD_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  cmd->setCallbacks(new CmdEvents());
  service->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  adv->start();

  Serial.printf("probe ready: load cell %s, thermometer %s\n", haveScale ? "ok" : "missing", haveTemp ? "ok" : "missing");
}

void loop() {
  if (tareRequested && haveScale) { scale.tare(10); tareRequested = false; }

  // The HX711 produces a new value 10 or 80 times a second; read it when ready.
  if (haveScale && scale.is_ready()) lastForce = scale.get_units(1);

  uint32_t now = millis();
  if (haveTemp && now - lastTempRead >= 250) { lastTempRead = now; lastTemp = mlx.readObjectTempC(); }

  if (now - lastSend >= 50) {
    lastSend = now;
    // Average a short burst so the envelope reading is steadier.
    uint32_t sum = 0;
    for (int i = 0; i < 8; i++) sum += analogReadMilliVolts(PIN_EMG);
    float packet[3] = { haveScale ? lastForce : NAN, sum / 8.0f, haveTemp ? lastTemp : NAN };
    if (connected) { dataChar->setValue((uint8_t *)packet, sizeof(packet)); dataChar->notify(); }
  }
}
