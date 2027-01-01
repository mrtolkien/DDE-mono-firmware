// Copyright 2027 Tolki (@mrtolkien)
// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once

/* Two presses of RESET within half a second open the bootloader. */
#define RP2040_BOOTLOADER_DOUBLE_TAP_RESET
#define RP2040_BOOTLOADER_DOUBLE_TAP_RESET_TIMEOUT 500U

/* The lines of the matrix run side by side for 20 cm. The pull-ups of the
 * controller need up to about 25 us to bring a column back up. */
#define MATRIX_IO_DELAY 50

/* One chain of SK6812MINI-E and SK6812SIDE-A. Nanoseconds. */
#define WS2812_LED_COUNT 59
#define WS2812_T0H 300
#define WS2812_T1H 700
#define WS2812_TRST_US 300
/* The DMA of the RP2040 has one priority bit. QMK's default of 3 also sets a
 * bit of the transfer size next to it, which then has a reserved value. */
#define RP_DMA_PRIORITY_WS2812 1

#define MONO_LIGHT_POWER_PIN GP12
/* Everything on the board shares the 500 mA of a USB port. */
#define MONO_LIGHT_MAX_MA 300

/* Gives the crystal more time to start. */
#define PICO_XOSC_STARTUP_DELAY_MULTIPLIER 64
