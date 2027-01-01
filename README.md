# Firmware for the DokoDemoErgo Mono

Two firmwares for the same keyboard, the version without trackpads: 34 Kailh Choc v1 keys, four buttons, 59 lights, an RP2040, USB only.

**We recommend QMK for now.** It does far more with the lights, and Vial sets them too. Take ZMK if you already use it on another keyboard.

| | Change keys with | Light patterns | File |
|---|---|---|---|
| **QMK** (recommended) | [Vial](https://get.vial.today), or [vial.rocks](https://vial.rocks) in Chrome | 19, six of them react to typing; set in Vial or with keys | `dokodemo_mono-qmk-vial.uf2` |
| **ZMK** | [ZMK Studio](https://zmk.studio), in Chrome or as an app | 4; set with keys only | `dokodemo_mono-zmk-studio.uf2` |

Both start with the same keys, and you can change those without a new firmware. A third file, `dokodemo_mono-qmk-default.uf2`, is plain QMK without an app.

> [!WARNING]
> **No real keyboard has run this yet.** The first boards are not made. All three firmwares were tested in an emulator of the chip, with the matrix, the lights, the flash memory and a USB computer around it: see [Tests](#tests).

## Put it on the keyboard

1. Hold **BOOT**, press **RESET**, let go of both. They are on the underside. The keyboard appears as the drive `RPI-RP2`.
2. Copy the `.uf2` file onto that drive. The keyboard restarts by itself.

The first start can take a few seconds more, while the keyboard writes its settings.

After that there are easier ways to get the drive back:

- Press **RESET** twice within half a second.
- On the Fn layer, press the left inner thumb key: hold Backspace, then Space, let go of Backspace and press it again.
- QMK only: hold **Q** while you plug in the keyboard.

To go from one firmware to the other, copy the other file. Each keeps its settings in its own place, and starts with its own keys.

## Change keys

**Vial** finds the keyboard by itself. For the matrix tester and for macros it asks you to unlock: hold **Q** and **;** (the top keys of both little fingers) for five seconds. Combos, tap dances, tapping times and light effects are in the app too. On Linux, Vial needs [one udev rule](https://get.vial.today/manual/linux-udev.html).

**ZMK Studio** asks you to unlock as well: on the Fn layer, press the right outer thumb key (Tab). Three empty layers are free to add. After a new firmware with another keymap, use *Restore Stock Settings* in Studio, or you keep the old keys.

## Keys

Colemak-DH for a computer set to US QWERTY. Blue is what a key does while it is held.

![All five layers](docs/keymap.svg)

- **Two keys at once:** X and C for Escape, `,` and `.` for Enter, `.` and `/` for the gaming layer and back, Z and `/` for Caps Word.
- **Home-row mods** only hold together with a key of the other hand, and never while you type fast.
- Differences in ZMK: on the Fn layer the right outer thumb unlocks Studio, and a tap on I locks the screen, a key that QMK does not have.

## Lights

The 59 lights could take 2.6 A at full white, and a USB port gives 0.5 A. So both firmwares add up every frame, and dim it as a whole when it would take more than 300 mA. The colours stay right, and no setting in Vial or Studio can get past it.

The lights have their own power switch. It is on only when the computer is awake and something is lit, because even black lights take 35 mA.

## Build it

With Docker running:

    make

The files land in `build/`. The first time takes a while: the sources need 2.3 GB on the disk, and the two containers 7 GB. `make vial`, `make zmk` and `make qmk` build only one. The versions of everything are pinned in the `Makefile` and in `zmk/config/west.yml`.

| To change | Edit |
|---|---|
| The keys, QMK and Vial | `qmk/keyboards/dokodemo/mono/keymaps/default/keymap.c`, then `make generate` for the picture |
| The combos and times that Vial starts with | `qmk/keyboards/dokodemo/mono/keymaps/vial/keymap.c` |
| The keys, ZMK | `zmk/boards/dokodemo_mono/dokodemo_mono.keymap` |
| The pins, key places and lights, for both | `board.json`, then `make generate` |
| The light effects and USB names of QMK | `tools/keyboard.in.json`, then `make generate` |

To build ZMK from your own `zmk-config`, add this repository as a module to your `west.yml`, and use the board `dokodemo_mono//zmk` with the snippet `studio-rpc-usb-uart`.

## Tests

    make test

This runs the finished files, not parts of the code, in the emulator [rp2040js](https://github.com/wokwi/rp2040js). It needs Node.js 20 or newer, and Python 3. Around the chip stand a matrix with diodes and slow lines, lights that read their data line by its pulses, flash memory, and a computer that speaks USB. The tests press every key, and check home-row mods, layers, combos, the order and power of the lights, sleep, the bootloader, and that changes made through the protocols of Vial and ZMK Studio survive a power cut.

What only a real keyboard can show:

- the real current and brightness of the lights, and whether they start cleanly
- whether 50 µs between rows is enough for the long lines (calculated: 25 µs)
- the Vial and ZMK Studio apps themselves: the tests speak their protocols, and do not open the apps
- waking a sleeping computer, and USB hubs

The USB numbers are placeholders: QMK's `FEED:4D4E`, and the one that all ZMK keyboards share. A keyboard that is sold needs its own.

## Licence

`qmk/` is GPL-2.0-or-later, like QMK. Everything else is MIT.
