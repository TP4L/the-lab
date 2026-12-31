# Body Scan

A body-map log for tension, tenderness and feelings, plus an optional handheld
probe that measures three of the numbers for you.

- App: `public/body-scan.html` (open it directly, or at `/body-scan.html` on the site)
- Logic: `public/body-scan-core.js`, tested by `test/body-scan.test.js` (`node --test test/body-scan.test.js`)
- Probe firmware: `firmware/body_probe/body_probe.ino`

It is a personal log compared against your own baseline. It does not diagnose
injury or illness.

## What the app does

| Tab | What it is for |
|---|---|
| Scan | Tap any of 50 areas (front and back, left and right) and log tightness, pain, pressure tolerated, resting muscle activity, skin temperature and a note. Guided scans walk a preset list of sites. The map colours by latest reading or by change from baseline. |
| Feelings | Check in: name the feeling, rate it, tap where you feel it, note what was happening. Then work through it in four steps (settle, process, replace, re-rate) and optionally re-measure the areas you named. |
| Trends | Each area's history, one small chart per measure, left and right drawn together. |
| Insights | Left-against-right gaps, changes from baseline, tightness on days with and without each feeling, where each feeling lands in the body, and before/after for work-throughs. |
| Probe | Connect the probe over Bluetooth, zero it, calibrate it, or try a simulator. |
| Data | People, units, backup and restore (JSON), spreadsheet export (CSV), sample data. |

Everything is stored in the browser's local storage on that device. Nothing is
sent anywhere. Use the backup button to move data between devices.

### How the numbers are judged

| Measure | Unit | Listed as notable when |
|---|---|---|
| Tightness, pain | 0–10, self-rated | 2 points from baseline, or 2 points between sides |
| Pressure tolerated | kg (or lb) | 20% below baseline, or 20% between sides |
| Resting muscle activity | mV at the sensor output | 30% above baseline, or 30% between sides |
| Skin temperature | °C (or °F) | 0.5 °C from baseline or between sides |

- **Baseline** is the median of an area's first three readings. Change is
  reported from the fourth reading on.
- **Sides** are compared only when both were measured within 36 hours.
- **Feelings** are compared once a feeling has at least 3 days with it and 3
  days without, each with a tightness reading. The table shows what moved
  together, not what caused what.

These thresholds are starting points chosen for this app, not clinical cut-offs.
They live in the `METRICS` table at the top of `public/body-scan-core.js`.

### The feelings side

The check-in and work-through follow the shape of Karol K. Truman's *Healing
Feelings… From Your Heart*: name the feeling, process it, replace it, and repeat
the same feeling daily (the book suggests 21 days in a row, which the app counts).
The book's own wording is not included. The Process step has a box for the words
you use, saved on your device and shown each session.

The app's feeling list and suggested replacements are its own and can be
overridden by typing.

## Building the probe

### Parts

| Part | Pick | Notes |
|---|---|---|
| Controller | Adafruit ESP32 Feather V2 | Bluetooth, USB-C, built-in LiPo charging |
| Muscle sensor | MyoWare 2.0 Muscle Sensor | Needs three wires soldered: power, ground, ENV |
| Force | 5 kg bar load cell + HX711 amplifier | Mount one end to the handle, the tip on the other |
| Skin temperature | GY-906 module (MLX90614) | Non-contact, hold about 2 cm from skin |
| Electrodes | Snap gel electrode pads | Three per placement |
| Battery | 3.7 V LiPo, 400–500 mAh, JST-PH | Check plug polarity against the Feather before connecting |

### Wiring

| From | To (Feather V2) |
|---|---|
| HX711 VCC / GND | 3V / GND |
| HX711 DT | pin 33 |
| HX711 SCK | pin 32 |
| MyoWare + / − | 3V / GND |
| MyoWare ENV | A2 (pin 34) |
| GY-906 VIN / GND | 3V / GND |
| GY-906 SDA / SCL | SDA / SCL |
| Load cell red, black, white, green | HX711 E+, E−, A−, A+ |

Load cell wire colours vary by maker. If the pressure reads negative when you
press, swap the A+ and A− wires.

### Flashing

1. Install the Arduino IDE and the ESP32 board package, and select *Adafruit Feather ESP32 V2*.
2. In the Library Manager install **HX711** (Bogdan Necula) and **Adafruit MLX90614 Library**.
3. Open `firmware/body_probe/body_probe.ino` and upload.
4. Open the serial monitor at 115200 baud. It prints which sensors were found.

The sketch compiles against those libraries by design but has not yet been run
on hardware, so treat the first power-up as a test.

### Connecting

Web Bluetooth works in Chrome and Edge on Android, Windows, macOS and Linux. It
does not work in any iPhone or iPad browser; there you type numbers in by hand.
The page must be served over HTTPS (the deployed site) or from `localhost`.

1. Probe tab → **Connect probe** → choose *LAB Body Probe*.
2. With nothing touching the tip, **Zero the pressure tip**.
3. Rest a known weight on the tip, type it in, **Calibrate**.

### Bluetooth protocol

| | UUID | |
|---|---|---|
| Service | `7a1e0001-5b0d-4c8e-9f3a-2d6c1b9e4a10` | |
| Data | `7a1e0002-…` | notify, 20 Hz, three little-endian float32: force kg, EMG mV, skin °C. NaN = sensor missing. |
| Command | `7a1e0003-…` | write `t` to zero the load cell |

### Taking readings

- **Pressure tolerated:** press in slowly and stop when pressure turns to
  discomfort. Use the peak. Lower means more tender.
- **Resting activity:** two electrodes along the muscle, the reference on a bony
  spot nearby, person relaxed, then take the 5 second average. Same placement
  every time, or the numbers will not compare.
- **Skin temperature:** uncover the area for a few minutes first, and measure
  both sides in the same session.

### Safety

- Battery power only while electrodes are on the body. Never while plugged into
  a charger or computer.
- Do not press on the front of the neck, over the spine, or on injured, numb or
  broken skin.
