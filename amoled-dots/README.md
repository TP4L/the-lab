# AMOLED dots

Claude, ChatGPT and Grok on a Waveshare ESP32-S3-Touch-AMOLED-1.75C (or 1.75).
Tap a coloured dot to ask the question shown; tap the question to change it.
**Hold** a dot and speak to send your own task; the reply is text (no speaker yet).
Speech is turned into text on your computer by faster-whisper, which downloads a
model on first run. Voice works over Wi-Fi only.

**Status:** not yet run on a real board.

## 1. Server (your computer)

    cd server
    python3 -m venv .venv && . .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env      # then fill in DEVICE_TOKEN and your keys
    python server.py

API keys come from the Claude Console, the OpenAI platform and the xAI console,
and are billed by usage, separately from chat subscriptions. The server is plain
HTTP: run it on your home network only, and don't expose it to the internet.

## 2. Board (Arduino IDE)

1. Install the **esp32** board package by Espressif, version 3.3.10.
2. Copy the folders in Waveshare's `examples/arduino/libraries` into your Arduino
   `libraries` folder. Use the repo for your board:
   [1.75C](https://github.com/waveshareteam/ESP32-S3-Touch-AMOLED-1.75C) or
   [1.75](https://github.com/waveshareteam/ESP32-S3-Touch-AMOLED-1.75). Their pins differ.
3. Install **ArduinoJson** (version 7) from the Library Manager.
4. In `amoled_dots/`, copy `secrets.h.example` to `secrets.h` and fill it in.
   Copy Waveshare's `board_config/pin_config.h` next to it if the IDE can't find it.
5. Board: *ESP32S3 Dev Module*. USB CDC On Boot: *Enabled*. Flash Size: *32MB* on the 1.75C, *16MB* on the 1.75.
   Partition Scheme: a *3MB APP* option for your flash size. PSRAM: *OPI PSRAM*.
6. Copy `es7210.cpp`, `es7210.h` and `audio_hal.h` from Waveshare's 1.75C
   `06_ES7210` example into `amoled_dots/`.
7. Upload.

If taps land on the wrong dot, the Serial Monitor prints the coordinates of each tap.

## 3. Through your phone over Bluetooth

The board has Bluetooth Low Energy only, so it can't use the phone's internet by
itself. A web page on the phone passes each question to the server and the answer
back. While the phone is connected the board uses it; otherwise it uses Wi-Fi.

- **The page needs an HTTPS address.** Browsers block Bluetooth on the plain
  `http://192.168...` address. Put the server on an HTTPS host, or behind an HTTPS
  tunnel, then open that address on the phone. That makes it reachable from the
  internet, so use a long random `DEVICE_TOKEN` and set spending limits on your
  API accounts.
- **Android:** open the address in Chrome. **iPhone:** Safari and Chrome can't do
  Web Bluetooth; use a browser that can, such as Bluefy.
- Enter the device token, tap **Connect to board**, and pick *AMOLED dots*.
  Keep the page open with the screen on.

Anyone nearby could connect to the board while no phone is connected. No keys
or passwords are sent from it.

## 4. To-do list from your iPhone

Tap the blue **To-do** dot to see the *Board* list from Apple Reminders, or
**hold** it and speak to add an item. It all goes through the iPhone over Bluetooth, so no Mac, Wi-Fi or API key is needed.

1. Open `ios/BoardTodo.xcodeproj` in Xcode.
2. Select the BoardTodo target, **Signing & Capabilities**, and pick your team
   (a free Apple ID works). If Xcode says the bundle identifier is taken, change it.
3. Plug in the iPhone, turn on Developer Mode if asked, select it and press Run.
4. Allow Bluetooth, Reminders and Speech Recognition. Don't also pair the board in iOS Settings.

With a paid developer account the install lasts about a year (7 days with a free
Apple ID). Keep the app open while adding by voice.

## About your ChatGPT Dot

The ChatGPT button talks to the OpenAI API. It is **not** your Dot: it has none of
the Dot's memory or connected apps. No public API for messaging a Dot turned up
(searched December 2026).

To create the Dot itself, open the ChatGPT desktop or mobile app and pick
**Dot / Dots** in the sidebar
([OpenAI's guide](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot)).
