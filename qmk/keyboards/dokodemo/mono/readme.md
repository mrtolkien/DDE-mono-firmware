# DokoDemoErgo Mono

A one-piece ergonomic keyboard with 34 Kailh Choc v1 keys, four buttons and 59 lights. This is the version without trackpads.

* Keyboard Maintainer: [Tolki](https://github.com/mrtolkien)
* Hardware Supported: DDE Mono NoTouchPads, RP2040
* Hardware Availability: not sold yet

Make example for this keyboard (after setting up your build environment):

    make dokodemo/mono:default

Flashing example for this keyboard:

    make dokodemo/mono:default:flash

See the [build environment setup](https://docs.qmk.fm/#/getting_started_build_tools) and the [make instructions](https://docs.qmk.fm/#/getting_started_make_guide) for more information. Brand new to QMK? Start with our [Complete Newbs Guide](https://docs.qmk.fm/#/newbs).

## Bootloader

Enter the bootloader in one of these ways. The keyboard then appears as the drive `RPI-RP2`:

* **Two presses of RESET** on the underside, within half a second
* **BOOT and RESET**: hold BOOT and press RESET, both on the underside
* **Q while plugging in**: hold the top key of the left little finger and plug in the keyboard
* **Keycode**: `QK_BOOT`, on the Fn layer
