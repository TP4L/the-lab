# Film tagger logger (M5Stack Cardputer, standalone)

Tag on the Cardputer while the film plays on another screen. Every tag is a row
on the SD card (`LAB_001.CSV`, `LAB_002.CSV` ...). Import the file into the web
tool: Export tab, Import device log.

Needs a microSD card in the Cardputer. Without one it still shows rows on screen but saves nothing.

## Keys
| Key | Does |
|---|---|
| Space | Start or resync the clock. Press it the moment you press play on the clip. |
| S H T V P R D | Start a Scramble, Hands, Them, Serve point, Point, Ready or Drill line |
| Shift + that key | Mark the moment and fill in nothing. Finish it later in the web tool. |
| X / J | Flag off / Hands light off |
| W / L | Point won / lost |
| Z | Undo the last row |
| While answering | The letter shown, `/` cannot see, Enter skip, Del back, `` ` `` cancel |

## Flash it
1. Install PlatformIO (the VS Code extension is easiest).
2. Open this folder, plug the Cardputer in, press Upload. If it is not found, hold G0 while switching it on.

Not yet compiled or run on a device. The tagging engine in `../../shared` is tested on a computer
(`g++ -std=c++17 shared/test_core.cpp`). The Cardputer's SD pins, keyboard calls and screen drawing are untested.
Firmware for using the Cardputer as a plain USB keyboard instead is in `../film-tagger-keypad`.
