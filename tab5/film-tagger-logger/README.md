# Film tagger logger (M5Stack Tab5, standalone touch pad)

A big-button tagging pad. Tap SYNC the moment you press play on the clip, then tap tags
while you watch. Each answer is a large touch button. Score and blows use a number pad.
QUICK mode marks the moment on one tap and leaves the answers blank to fill in later.
Rows go to the SD card (`LAB_001.CSV` ...). Import the file in the web tool: Export tab, Import device log.

## Flash it
1. Install PlatformIO and open this folder. The Tab5 is an ESP32-P4, so this uses the pioarduino
   platform in `platformio.ini`. Check M5Stack's Tab5 getting-started page in case the platform
   or board names have changed.
2. Plug the Tab5 in by USB-C and press Upload.

Not yet compiled or run on a device. The tagging engine in `../../shared` is tested on a computer.
The SD pin numbers, screen layout and touch handling are written from memory of M5Stack's Tab5
examples and are the likeliest things to need a fix on first run. Send me the build error or a photo
of the screen and I will fix it.
